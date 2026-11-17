import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { PrismaClient } from '@prisma/client';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  DEFAULT_PORT,
  DEFAULT_CLIENT_URL,
  SOCKET_IO_PING_TIMEOUT,
  SOCKET_IO_PING_INTERVAL,
  SOCKET_IO_CONNECT_TIMEOUT,
  MAX_MESSAGE_LENGTH,
} from './config/constants.js';
import { verifyAccessToken } from './utils/jwt.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Importar rutas
import roomRoutes from './routes/room.routes.js';
import authRoutes from './routes/auth.routes.js';
import friendRoutes from './routes/friend.routes.js';
import userRoutes from './routes/user.routes.js';
import matchmakingRoutes from './routes/matchmaking.routes.js';
import achievementRoutes from './routes/achievement.routes.js';
import notificationRoutes from './routes/notification.routes.js';
import tournamentRoutes from './routes/tournament.routes.js';
import { goRouter } from './routes/go.routes.js';
import { createAdminApp, isAdminRequest } from './admin/app.js';
import { handleSocketMatchmaking, startMatchmakingSweep } from './controllers/matchmaking-controller.js';
import { validateChessMove, validatePlayerInGame } from './utils/game-validator.js';
import { finalizeGame, finishIfOver, parseJson, seatControlling, seatPlayerId } from './utils/game-finalizer.js';
import logger from './utils/logger.js';
import { createNotification } from './controllers/notification-controller.js';

// Inicializar Prisma
export const prisma = new PrismaClient();

// Inicializar Express
const app = express();

// Trust proxy para HTTPS (necesario cuando está detrás de reverse proxy/load balancer)
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);

  // Redirect HTTP a HTTPS en producción
  app.use((req, res, next) => {
    // El healthcheck de la plataforma llega por HTTP interno sin X-Forwarded-Proto:
    // redirigirlo haría fallar el despliegue.
    if (req.path.startsWith('/api/health')) return next();
    if (req.protocol === 'http') {
      return res.redirect(301, `https://${req.hostname}${req.originalUrl}`);
    }
    next();
  });
}
const httpServer = createServer(app);

// Panel de administración: solo en su subdominio (ADMIN_HOST). Va antes de CORS, Helmet y
// los límites de la web porque tiene los suyos. En el dominio principal /admin no existe.
const adminApp = createAdminApp(path.join(__dirname, '../../dist'));
app.use((req, res, next) => {
  if (isAdminRequest(req)) return adminApp(req, res, next);
  if (req.path === '/admin' || req.path.startsWith('/admin/') || req.path.startsWith('/admin-api')) {
    res.status(404).json({ success: false, error: 'Ruta no encontrada' });
    return;
  }
  next();
});

// Definir orígenes permitidos desde variable de entorno
const corsOriginsEnv = process.env.CORS_ALLOWED_ORIGINS;
const allowedOrigins: string[] = corsOriginsEnv
  ? corsOriginsEnv.split(',').map(origin => origin.trim())
  : [process.env.CLIENT_URL || DEFAULT_CLIENT_URL];

// En desarrollo, añadir localhost con puertos comunes
if (process.env.NODE_ENV !== 'production') {
  const devOrigins = [
    'http://localhost:5173',
    'http://localhost:3010',
    'http://localhost:3011',
  ];
  for (const origin of devOrigins) {
    if (!allowedOrigins.includes(origin)) {
      allowedOrigins.push(origin);
    }
  }
}

// ---------- Historial de jugadas ----------
const MOVE_QUALITIES = ['BOOK', 'GOOD', 'REGULAR', 'MISTAKE'];
/** El cliente puede mandar la calidad en minúsculas: se guarda siempre en mayúsculas. */
const normalizeQuality = (q: unknown): string => {
  const v = String(q ?? '').toUpperCase();
  return MOVE_QUALITIES.includes(v) ? v : 'REGULAR';
};

/** Jugadas de carta especial que se guardan en el historial (no mueven pieza). */
const SPECIAL_MOVE_KINDS = ['reverse', 'skip', 'restore', 'rescue'];

/**
 * Guarda una jugada de carta especial (Reverse, Skip, +2, rescate con Wild).
 * El detalle (tipo, carta, piezas recuperadas, ejército tras el Reverse) va en
 * `cardPlayed` como JSON; así no hace falta cambiar el esquema.
 */
const recordSpecialMove = async (gameId: string, event: any, playerColor: string, userId?: string) => {
  if (!event || typeof event !== 'object' || !SPECIAL_MOVE_KINDS.includes(event.kind)) return;
  const restored = Array.isArray(event.restored)
    ? event.restored.slice(0, 16).map((p: any) => ({
        type: String(p?.type ?? ''),
        color: String(p?.color ?? ''),
        square: String(p?.square ?? ''),
      }))
    : [];
  await prisma.move.create({
    data: {
      roomId: gameId,
      moveNumber: Number.isFinite(Number(event.moveNumber)) ? Number(event.moveNumber) : 0,
      playerColor: String(event.player || playerColor).toUpperCase() === 'BLACK' ? 'BLACK' : 'WHITE',
      userId: userId || undefined,
      pieceType: event.kind === 'rescue' ? 'king' : null,
      from: null,
      to: typeof event.to === 'string' ? event.to.slice(0, 4) : '',
      captured: typeof event.captured === 'string' ? event.captured.slice(0, 12) : null,
      cardPlayed: JSON.stringify({
        kind: event.kind,
        card: event.card ?? null,
        restored,
        army: event.army ?? null,
      }),
      quality: normalizeQuality(event.quality),
    },
  });
};

// Función helper para verificar CORS
const checkOrigin = (origin: string | undefined, callback: (err: Error | null, allow?: boolean) => void) => {
  // Permitir conexiones sin origin (como apps móviles)
  if (!origin) return callback(null, true);

  if (allowedOrigins.includes(origin)) {
    return callback(null, true);
  }

  // En desarrollo, permitir cualquier origen de localhost
  // (también 127.0.0.1 y [::1]: son el mismo equipo con otro origen, útil para
  // probar dos sesiones en el mismo navegador)
  if (process.env.NODE_ENV !== 'production' && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)) {
    return callback(null, true);
  }

  return callback(new Error('No permitido por CORS'));
};

// Inicializar Socket.IO con optimizaciones para baja latencia
const io = new Server(httpServer, {
  cors: {
    origin: checkOrigin,
    methods: ['GET', 'POST'],
    credentials: true
  },
  pingTimeout: SOCKET_IO_PING_TIMEOUT,
  pingInterval: SOCKET_IO_PING_INTERVAL,
  transports: ['websocket', 'polling'], // WebSocket primero para menor latencia
  connectTimeout: SOCKET_IO_CONNECT_TIMEOUT
});

// Mapeo de usuario conectado -> socketId (exportado para notificaciones)
export const connectedUsers = new Map<string, string>();

// Rate limiting para Socket.IO: mapa de socketId -> { eventCount, resetTime }
const socketRateLimit = new Map<string, { count: number; resetTime: number }>();
const SOCKET_RATE_LIMIT_WINDOW = 1000; // 1 segundo
const SOCKET_RATE_LIMIT_MAX = 50; // 50 eventos por segundo por socket

// Helper para verificar rate limit de socket
const checkSocketRateLimit = (socketId: string): boolean => {
  const now = Date.now();
  const limit = socketRateLimit.get(socketId);

  if (!limit || now > limit.resetTime) {
    socketRateLimit.set(socketId, { count: 1, resetTime: now + SOCKET_RATE_LIMIT_WINDOW });
    return true;
  }

  if (limit.count >= SOCKET_RATE_LIMIT_MAX) {
    return false;
  }

  limit.count++;
  return true;
};

// Limpiar rate limits antiguos cada 10 segundos
setInterval(() => {
  const now = Date.now();
  for (const [socketId, limit] of socketRateLimit.entries()) {
    if (now > limit.resetTime) {
      socketRateLimit.delete(socketId);
    }
  }
}, 10000);

// Helper para que controllers envíen notificaciones por socket
export function getIO() {
  return io;
}

// Middleware de autenticación JWT para sockets
// Permite conexiones anónimas (espectadores) pero verifica el token si se proporciona
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;

  if (token) {
    try {
      const payload = verifyAccessToken(token);
      // Guardar datos del usuario autenticado en socket.data
      (socket as any).userId = payload.userId;
      (socket as any).username = payload.username;
      (socket as any).isAuthenticated = true;
    } catch (error) {
      // Token inválido — conectar como anónimo pero sin privilegios
      console.warn(`Socket ${socket.id} con token inválido, conectando como anónimo`);
      (socket as any).isAuthenticated = false;
    }
  } else {
    // Sin token — conexión anónima permitida (espectadores, salas privadas)
    (socket as any).isAuthenticated = false;
  }

  next();
});

// Middleware
app.use(cors({
  origin: checkOrigin,
  credentials: true
}));

// Security headers con Helmet
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      // static.cloudflareinsights.com: Cloudflare Web Analytics (lo inyecta Cloudflare en el HTML)
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://static.cloudflareinsights.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "ws:", "wss:", "https://cloudflareinsights.com"],
      fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
      objectSrc: ["'none'"],
      mediaSrc: ["'self'"],
      frameSrc: ["'none'"],
    },
  },
  crossOriginEmbedderPolicy: false,
}));

// HSTS (HTTP Strict Transport Security)
app.use(helmet.hsts({
  maxAge: 31536000, // 1 año
  includeSubDomains: true,
  preload: true,
}));

app.use(express.json());
app.use(cookieParser());

// Rate limiting global: 1000 requests por 15 minutos por IP (aumentado para soportar partidas activas)
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes, intenta de nuevo en 15 minutos' },
});
app.use(globalLimiter);

// Rate limiting más estricto para auth (previene fuerza bruta)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 20 : 100, // Más permisivo en desarrollo
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados intentos de autenticación, intenta de nuevo en 15 minutos' },
  // Solo cuentan los intentos fallidos: un login correcto no consume cupo.
  skipSuccessfulRequests: true,
});
// Solo login (fuerza bruta). /refresh y /me se llaman en cada carga
// de página y no deben agotar este límite.
app.use('/api/auth/login', authLimiter);

// Registro: cuenta todas las peticiones para frenar la creación masiva de cuentas.
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 10 : 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiados registros desde esta IP, intenta de nuevo más tarde' },
});
app.use('/api/auth/register', registerLimiter);

// Recuperar contraseña: pocos intentos por IP (cada uno puede enviar un correo)
const passwordResetLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 12 : 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Demasiadas solicitudes. Inténtalo de nuevo más tarde.' },
});
app.use('/api/auth/forgot-password', passwordResetLimiter);
app.use('/api/auth/reset-password', passwordResetLimiter);

// Enlaces de redes sociales (/go/:red) y su recuento (/api/stats/referrals)
app.use(goRouter);

// Rutas API
app.use('/api/auth', authRoutes);
app.use('/api/rooms', roomRoutes);
app.use('/api/friends', friendRoutes);
app.use('/api/users', userRoutes);
app.use('/api/matchmaking', matchmakingRoutes);
app.use('/api/achievements', achievementRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/tournaments', tournamentRoutes);

// Health check
app.get('/api/health', async (req, res) => {
  const health: { status: string; timestamp: string; database?: string; error?: string } = {
    status: 'ok',
    timestamp: new Date().toISOString(),
  };

  try {
    await prisma.$queryRaw`SELECT 1`;
    health.database = 'connected';
    res.json(health);
  } catch (error) {
    health.status = 'degraded';
    health.database = 'disconnected';
    health.error = 'No se puede conectar a la base de datos';
    res.status(503).json(health);
  }
});

// Health check detallado (para monitoreo de producción)
app.get('/api/health/detailed', async (req, res) => {
  try {
    const [userCount, gameCount, sessionCount] = await Promise.all([
      prisma.user.count(),
      prisma.gameRoom.count(),
      prisma.session.count(),
    ]);

    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      database: 'connected',
      stats: {
        users: userCount,
        gameRooms: gameCount,
        sessions: sessionCount,
      },
    });
  } catch (error) {
    res.status(503).json({
      status: 'error',
      timestamp: new Date().toISOString(),
      database: 'disconnected',
      error: process.env.NODE_ENV === 'production' ? 'Database unavailable' : String(error),
    });
  }
});

// 404 JSON para rutas API inexistentes (antes del fallback SPA)
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, error: 'Ruta no encontrada' });
});

// Servir frontend estático en producción (después de todas las rutas API)
if (process.env.NODE_ENV === 'production') {
  const distPath = path.join(__dirname, '../../dist');
  app.use('/assets', express.static(path.join(distPath, 'assets'), { immutable: true, maxAge: '1y' }));
  app.use(express.static(distPath, { index: false, maxAge: '1h' }));
  // Los navegadores piden /favicon.ico por su cuenta: se sirve el PNG
  app.get('/favicon.ico', (_req, res) => {
    res.type('image/png').sendFile(path.join(distPath, 'favicon-128.png'), { maxAge: '1d' });
  });

  // SPA fallback: rutas de la app (sin extensión) van al index.html. Un archivo
  // inexistente (p. ej. /assets/hash-antiguo.js tras un redespliegue) responde 404
  // en lugar de HTML, para no romper la carga de scripts ni de modelos.
  app.get('*', (req, res) => {
    if (path.extname(req.path)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

// Manejo de errores global
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  logger.error('Error:', err);
  res.status(err.status || 500).json({
    error: err.message || 'Error interno del servidor'
  });
});

// Socket.IO - Manejo de conexiones
io.on('connection', (socket) => {
  logger.info('Cliente conectado:', socket.id);

  // Un socket autenticado queda localizable por su userId desde que conecta (invitaciones,
  // avisos de torneo, notificaciones). Antes dependía de un 'user:register' que ningún
  // cliente emitía, así que esos avisos no llegaban a nadie.
  const authedUserId = (socket as any).userId;
  if ((socket as any).isAuthenticated && authedUserId) {
    connectedUsers.set(authedUserId, socket.id);
  }

  // Middleware de rate limiting para eventos críticos
  const rateLimitCheck = (eventName: string): boolean => {
    if (!checkSocketRateLimit(socket.id)) {
      logger.warn(`Rate limit excedido para socket ${socket.id} en evento ${eventName}`);
      socket.emit('error', { message: 'Demasiados eventos, espera un momento' });
      return false;
    }
    return true;
  };

  // Ping/Pong para medición de latencia del cliente
  socket.on('ping', (callback) => {
    if (typeof callback === 'function') callback();
  });

  // Registrar usuario conectado (mapear userId -> socketId)
  // Si el socket está autenticado con JWT, usar el userId del token
  socket.on('user:register', (userId: string) => {
    const socketUserId = (socket as any).userId;
    const isAuthenticated = (socket as any).isAuthenticated;

    if (isAuthenticated && socketUserId) {
      // Socket autenticado: usar el userId del token (ignorar el userId del cliente)
      if (socketUserId !== userId) {
        console.warn(`Socket ${socket.id} intentó registrarse como ${userId} pero el token dice ${socketUserId}`);
      }
      connectedUsers.set(socketUserId, socket.id);
      logger.info(`Usuario autenticado ${socketUserId} registrado con socket ${socket.id}`);
    } else {
      // Socket anónimo: permitir registro con userId proporcionado (compatibilidad)
      // Pero solo si el userId parece válido (no es un socketId inventado)
      if (userId && typeof userId === 'string' && userId.length > 0) {
        connectedUsers.set(userId, socket.id);
        logger.info(`Usuario anónimo ${userId} registrado con socket ${socket.id}`);
      }
    }
  });

  // Invitación de juego: se guarda como notificación (aparece en la campana aunque el panel
  // esté cerrado o el invitado entre más tarde) y se avisa en tiempo real si está conectado.
  socket.on('game:invite', async (data) => {
    if (!rateLimitCheck('game:invite')) return;
    // El remitente sale del token del socket, nunca de lo que envía el cliente (evita suplantación)
    const fromUserId = (socket as any).userId;
    const fromUsername = (socket as any).username;
    if (!fromUserId) return;
    const { toUserId, roomCode, matchType } = data || {};
    if (typeof toUserId !== 'string' || typeof roomCode !== 'string' || !/^\d{3}$/.test(roomCode)) return;

    try {
      // Solo entre amigos y a una sala que el remitente haya creado
      const [friendship, room] = await Promise.all([
        prisma.friendship.findFirst({
          where: {
            status: 'ACCEPTED',
            OR: [
              { requesterId: fromUserId, receiverId: toUserId },
              { requesterId: toUserId, receiverId: fromUserId },
            ],
          },
        }),
        prisma.gameRoom.findUnique({ where: { roomCode } }),
      ]);
      if (!friendship || !room || room.player1UserId !== fromUserId) return;

      await createNotification(
        toUserId,
        'game_invite',
        `${fromUsername || 'Un amigo'} te invita a una partida`,
        `/rooms/${roomCode}/waiting`
      );

      const targetSocketId = connectedUsers.get(toUserId);
      if (targetSocketId) {
        io.to(targetSocketId).emit('game:invite-received', { fromUserId, fromUsername, roomCode, matchType });
      }
    } catch (error) {
      logger.error('Error al enviar invitación de juego:', error);
    }
  });

  // Invitación aceptada
  socket.on('game:invite-accepted', (data) => {
    const { fromUserId, roomId } = data;
    const targetSocketId = connectedUsers.get(fromUserId);
    if (targetSocketId) {
      io.to(targetSocketId).emit('game:invite-accepted', {
        toUserId: data.toUserId,
        roomId
      });
    }
  });

  // Invitación rechazada
  socket.on('game:invite-declined', (data) => {
    const { fromUserId } = data;
    const targetSocketId = connectedUsers.get(fromUserId);
    if (targetSocketId) {
      io.to(targetSocketId).emit('game:invite-declined', {
        toUserId: data.toUserId
      });
    }
  });

  // Unirse a una sala de partida
  socket.on('game:join', async (gameId: string) => {
    socket.join(`game:${gameId}`);
    logger.info(`Socket ${socket.id} se unió a game:${gameId}`);

    // Obtener estado actual de la sala y enviarlo al cliente
    try {
      const room = await prisma.gameRoom.findUnique({
        where: { id: gameId },
        include: {
          moves: {
            orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }]
          }
        }
      });

      if (room) {
        socket.emit('game:state', { gameId, state: room });
      }
    } catch (error) {
      logger.error('Error al obtener estado de la sala:', error);
    }
  });

  // Salir de una sala de partida
  socket.on('game:leave', (gameId: string) => {
    socket.leave(`game:${gameId}`);
    logger.info(`Socket ${socket.id} salió de game:${gameId}`);
  });

  // Unirse a una sala por código
  socket.on('room:join', async (roomCode: string) => {
    try {
      const room = await prisma.gameRoom.findUnique({
        where: { roomCode }
      });

      if (room) {
        socket.join(`room:${room.id}`);
        logger.info(`Socket ${socket.id} se unió a room:${room.id}`);

        // Notificar a otros en la sala que un jugador se unió
        socket.to(`room:${room.id}`).emit('player:joined', {
          roomId: room.id,
          player2Name: room.player2Name
        });

        // Salas de matchmaking/torneo: nacen en WAITING con los dos jugadores ya asignados.
        // Cuando entra uno de ellos la partida arranca (las privadas arrancan en /rooms/join).
        const userId = (socket as any).userId;
        const isParticipant = !!userId && (room.player1UserId === userId || room.player2UserId === userId);
        let started = false;
        if (room.status === 'WAITING' && room.player2Id && isParticipant) {
          const res = await prisma.gameRoom.updateMany({
            where: { id: room.id, status: 'WAITING' },
            data: { status: 'PLAYING', startedAt: new Date() }
          });
          started = res.count > 0;
        }

        // Enviar estado actual de la sala (a toda la sala si acaba de arrancar)
        const fullRoom = await prisma.gameRoom.findUnique({
          where: { id: room.id },
          include: {
            moves: {
              orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }]
            }
          }
        });

        if (fullRoom) {
          if (started) {
            io.to(`room:${room.id}`).emit('game:state', { gameId: room.id, state: fullRoom });
          } else {
            socket.emit('game:state', { gameId: room.id, state: fullRoom });
          }
        }
      }
    } catch (error) {
      logger.error('Error al unirse a la sala:', error);
    }
  });

  // Movimiento en el juego - Validar y persistir
  socket.on('game:move', async (data, callback) => {
    if (!rateLimitCheck('game:move')) {
      if (callback) callback({ success: false, error: 'Rate limit excedido' });
      return;
    }
    const { gameId, move, playerColor } = data;

    try {
      // Obtener estado actual del juego
      const room = await prisma.gameRoom.findUnique({
        where: { id: gameId }
      });

      if (!room) {
        if (callback) callback({ success: false, error: 'Sala no encontrada' });
        return;
      }

      // Validar que sea el turno del jugador
      if (room.currentTurn !== playerColor.toUpperCase()) {
        if (callback) callback({ success: false, error: 'No es tu turno' });
        return;
      }

      // Validar que el jugador pertenezca a la partida
      const socketUserId = (socket as any).userId;
      if (socketUserId && !validatePlayerInGame(playerColor, room, socketUserId)) {
        console.warn(`Usuario ${socketUserId} intentó mover en partida ${gameId} donde no participa`);
        if (callback) callback({ success: false, error: 'No eres parte de esta partida' });
        return;
      }

      // Validar reglas de ajedrez (si el movimiento incluye from/to)
      if (move.from && move.to && move.pieceType) {
        // Jugadas que le quedaban antes de esta (para la regla del jaque).
        const movesBefore = Math.max(
          room.movesRemaining ?? 0,
          typeof move.movesRemaining === 'number' ? move.movesRemaining + 1 : 0
        );
        const validation = validateChessMove(room.boardState, {
          from: move.from,
          to: move.to,
          pieceType: move.pieceType,
          captured: move.captured,
        }, playerColor, movesBefore);

        if (!validation.valid) {
          console.warn(`Movimiento inválido de ${playerColor} en ${gameId}: ${validation.reason} (${move.from} -> ${move.to})`);
          if (callback) callback({ success: false, error: `Movimiento inválido: ${validation.reason}` });
          return;
        }
      }

      // Persistir el movimiento
      const newMove = await prisma.move.create({
        data: {
          roomId: gameId,
          moveNumber: move.moveNumber,
          playerColor: playerColor.toUpperCase(),
          pieceType: move.pieceType,
          from: move.from,
          to: move.to,
          captured: move.captured,
          cardPlayed: move.cardPlayed ? JSON.stringify(move.cardPlayed) : null,
          quality: normalizeQuality(move.quality)
        }
      });

      // Actualizar estado del juego
      // Solo cambiar de turno cuando movesRemaining llegue a 0
      const newMovesRemaining = move.movesRemaining !== undefined ? move.movesRemaining : room.movesRemaining;
      const shouldSwitchTurn = newMovesRemaining <= 0;
      const currentTurn = playerColor.toUpperCase();
      const nextTurn = shouldSwitchTurn
        ? (currentTurn === 'WHITE' ? 'BLACK' : 'WHITE')
        : currentTurn;

      // turnStartedAt: se actualiza SOLO cuando el turno cambia de jugador
      const turnStartedAt = shouldSwitchTurn ? new Date() : undefined;

      const updatedRoom = await prisma.gameRoom.update({
        where: { id: gameId },
        data: {
          currentTurn: nextTurn,
          boardState: move.newBoardState || room.boardState,
          cardState: move.newCardState || room.cardState,
          movesRemaining: newMovesRemaining,
          ...(turnStartedAt ? { turnStartedAt } : {})
        }
      });

      await finishIfOver(gameId, move.newBoardState);

      // Obtener estado completo actualizado
      const fullRoom = await prisma.gameRoom.findUnique({
        where: { id: gameId },
        include: {
          moves: {
            orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }]
          }
        }
      });

      // Emitir a todos en la sala (incluyendo el que envió)
      io.to(`game:${gameId}`).emit('game:move', {
        gameId,
        move: newMove,
        state: fullRoom
      });

      // Confirmar al cliente que el movimiento fue procesado
      if (callback) callback({ success: true, move: newMove });

    } catch (error) {
      logger.error('Error al procesar movimiento:', error);
      if (callback) callback({ success: false, error: 'Error al procesar movimiento' });
    }
  });

  // Carta del juego jugada
  socket.on('game:play-card', async (data, callback) => {
    if (!rateLimitCheck('game:play-card')) {
      if (callback) callback({ success: false, error: 'Rate limit excedido' });
      return;
    }
    const { gameId, card, playerColor } = data;

    try {
      const room = await prisma.gameRoom.findUnique({
        where: { id: gameId }
      });

      if (!room) {
        if (callback) callback({ success: false, error: 'Sala no encontrada' });
        return;
      }

      // Solo los jugadores de la partida pueden jugar cartas (como en game:move)
      const socketUserId = (socket as any).userId;
      if (socketUserId && !validatePlayerInGame(playerColor, room, socketUserId)) {
        if (callback) callback({ success: false, error: 'No eres parte de esta partida' });
        return;
      }

      // Validar que sea el turno del jugador
      if (typeof playerColor !== 'string' || room.currentTurn !== playerColor.toUpperCase()) {
        if (callback) callback({ success: false, error: 'No es tu turno' });
        return;
      }

      // Actualizar estado del juego y también boardState + movesRemaining si vienen
      const updateData: any = {
        cardState: card.newCardState
      };

      // Si el cliente envía el estado completo del juego, actualizarlo
      if (card.newBoardState) {
        updateData.boardState = card.newBoardState;
      }

      // Actualizar movesRemaining según el efecto de la carta
      if (card.movesRemaining !== undefined) {
        updateData.movesRemaining = card.movesRemaining;
      }

      // Skip y +2 terminan el turno del que saca la carta: el cliente indica
      // a quién le toca ahora para que el rival no se quede bloqueado.
      if (card.currentTurn) {
        updateData.currentTurn = card.currentTurn;
        // Si cambió el turno, reiniciar el temporizador
        updateData.turnStartedAt = new Date();
      }

      const updatedRoom = await prisma.gameRoom.update({
        where: { id: gameId },
        data: updateData
      });

      // Reverse, Skip y +2 quedan en el historial de la partida.
      await recordSpecialMove(gameId, card.event, playerColor, socketUserId);
      // Mazo agotado = tablas.
      await finishIfOver(gameId, card.newBoardState);

      // Obtener estado completo actualizado
      const fullRoom = await prisma.gameRoom.findUnique({
        where: { id: gameId },
        include: {
          moves: {
            orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }]
          }
        }
      });

      // Emitir a todos en la sala
      io.to(`game:${gameId}`).emit('game:play-card', {
        gameId,
        card,
        state: fullRoom
      });

      if (callback) callback({ success: true });

    } catch (error) {
      logger.error('Error al procesar carta del juego:', error);
      if (callback) callback({ success: false, error: 'Error al procesar carta' });
    }
  });

  // Actualización de estado sin movimiento ni carta (rescate del rey)
  socket.on('game:update', async (data, callback) => {
    if (!rateLimitCheck('game:update')) {
      if (callback) callback({ success: false, error: 'Rate limit excedido' });
      return;
    }
    const { gameId, update, playerColor } = data;

    try {
      const room = await prisma.gameRoom.findUnique({ where: { id: gameId } });

      if (!room) {
        if (callback) callback({ success: false, error: 'Sala no encontrada' });
        return;
      }

      if (room.currentTurn !== playerColor.toUpperCase()) {
        if (callback) callback({ success: false, error: 'No es tu turno' });
        return;
      }

      const updateData: any = {};
      if (update.newBoardState) updateData.boardState = update.newBoardState;
      if (update.newCardState) updateData.cardState = update.newCardState;
      if (update.movesRemaining !== undefined) updateData.movesRemaining = update.movesRemaining;
      if (update.currentTurn) {
        updateData.currentTurn = update.currentTurn;
        // Si cambió el turno, reiniciar el temporizador
        updateData.turnStartedAt = new Date();
      }

      await prisma.gameRoom.update({ where: { id: gameId }, data: updateData });

      // Rescate del rey con el Wild: queda en el historial.
      await recordSpecialMove(gameId, update.event, playerColor, (socket as any).userId);
      // Rescate imposible (sin Wild) = derrota.
      await finishIfOver(gameId, update.newBoardState);

      const fullRoom = await prisma.gameRoom.findUnique({
        where: { id: gameId },
        include: {
          moves: {
            orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }]
          }
        }
      });

      io.to(`game:${gameId}`).emit('game:state', { gameId, state: fullRoom });

      if (callback) callback({ success: true });
    } catch (error) {
      logger.error('Error al actualizar el estado:', error);
      if (callback) callback({ success: false, error: 'Error al actualizar el estado' });
    }
  });

  // Rendición (no valida turno — cualquiera puede rendirse en cualquier momento)
  socket.on('game:resign', async (data, callback) => {
    const { gameId, playerColor } = data;

    try {
      const room = await prisma.gameRoom.findUnique({ where: { id: gameId } });
      if (!room) {
        if (callback) callback({ success: false, error: 'Sala no encontrada' });
        return;
      }

      if (room.status !== 'PLAYING') {
        if (callback) callback({ success: false, error: 'La partida no está en curso' });
        return;
      }

      // Gana quien controla el otro ejército (tras un Reverse no es el color inicial).
      const winner = playerColor.toUpperCase() === 'WHITE' ? 'BLACK' : 'WHITE';
      const swapped = !!parseJson(room.boardState)?.colorSwapped;
      const winnerId = seatPlayerId(room, seatControlling(room, winner, swapped));

      await prisma.gameRoom.update({
        where: { id: gameId },
        data: {
          status: 'FINISHED',
          winnerId: winnerId,
          finishedAt: new Date(),
        }
      });

      // Finalizar partida y actualizar ratings
      await finalizeGame(gameId, winnerId);

      const fullRoom = await prisma.gameRoom.findUnique({
        where: { id: gameId },
        include: { moves: { orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }] } }
      });

      io.to(`game:${gameId}`).emit('game:state', { gameId, state: fullRoom });
      if (callback) callback({ success: true });
    } catch (error) {
      logger.error('Error al procesar rendición:', error);
      if (callback) callback({ success: false, error: 'Error al procesar rendición' });
    }
  });

  // Sincronizar estado completo del juego
  socket.on('game:sync', async (data) => {
    const { gameId } = data;

    try {
      const room = await prisma.gameRoom.findUnique({
        where: { id: gameId },
        include: {
          moves: {
            orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }]
          }
        }
      });

      if (room) {
        socket.emit('game:state', { gameId, state: room });
      }
    } catch (error) {
      logger.error('Error al sincronizar estado:', error);
    }
  });

  // Tiempo de turno agotado — cambiar turno al rival
  socket.on('game:turn-timeout', async (data) => {
    const { gameId, playerColor } = data;

    try {
      const room = await prisma.gameRoom.findUnique({ where: { id: gameId } });
      if (!room) return;

      // Solo procesar si el turno coincide con el color que agotó el tiempo
      if (room.status !== 'PLAYING' || room.currentTurn !== String(playerColor).toUpperCase()) return;

      // Puede avisar cualquiera de los dos (si el que tiene el turno abandona, avisa
      // el rival), así que el servidor comprueba que el tiempo se agotó de verdad.
      const TURN_TIME_LIMIT_MS = 180_000;
      const TOLERANCE_MS = 5_000;
      if (room.turnStartedAt && Date.now() - room.turnStartedAt.getTime() < TURN_TIME_LIMIT_MS - TOLERANCE_MS) return;

      const nextTurn = playerColor.toUpperCase() === 'WHITE' ? 'BLACK' : 'WHITE';

      await prisma.gameRoom.update({
        where: { id: gameId },
        data: {
          currentTurn: nextTurn,
          movesRemaining: 0,
          turnStartedAt: new Date()
        }
      });

      const fullRoom = await prisma.gameRoom.findUnique({
        where: { id: gameId },
        include: {
          moves: { orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }] }
        }
      });

      io.to(`game:${gameId}`).emit('game:state', { gameId, state: fullRoom });
    } catch (error) {
      logger.error('Error al procesar timeout de turno:', error);
    }
  });

  // Chat en partida
  socket.on('game:chat', async (data) => {
    if (!rateLimitCheck('game:chat')) return;
    const { gameId, message, username, userId } = data;

    // Validar que no esté vacío
    if (!message || !message.trim()) return;

    // Limitar longitud del mensaje
    const truncated = message.trim().slice(0, MAX_MESSAGE_LENGTH);

    try {
      // Persistir en DB
      await prisma.chatMessage.create({
        data: {
          roomId: gameId,
          userId: userId || null,
          username: username || 'Anónimo',
          message: truncated,
        },
      });
    } catch (error) {
      logger.error('Error al guardar mensaje de chat:', error);
    }

    // Emitir a todos en la sala
    io.to(`game:${gameId}`).emit('game:chat', {
      gameId,
      message: truncated,
      username: username || 'Anónimo',
      userId,
      timestamp: new Date(),
    });
  });

  // Espectador: unirse a partida como espectador
  socket.on('game:spectate', async (gameId: string) => {
    try {
      const room = await prisma.gameRoom.findUnique({
        where: { id: gameId },
      });

      if (!room) {
        socket.emit('spectate:error', { message: 'Partida no encontrada' });
        return;
      }

      if (room.status !== 'PLAYING') {
        socket.emit('spectate:error', { message: 'La partida no está en curso' });
        return;
      }

      if (!room.allowSpectators) {
        socket.emit('spectate:error', { message: 'Espectadores no permitidos' });
        return;
      }

      socket.join(`game:${gameId}`);
      logger.info(`Socket ${socket.id} se unió como espectador a game:${gameId}`);

      // Enviar estado actual al espectador
      const fullRoom = await prisma.gameRoom.findUnique({
        where: { id: gameId },
        include: {
          moves: { orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }] },
        },
      });

      if (fullRoom) {
        socket.emit('game:state', { gameId, state: fullRoom });
        // Notificar que hay un nuevo espectador
        const spectatorCount = io.sockets.adapter.rooms.get(`game:${gameId}`)?.size ?? 0;
        io.to(`game:${gameId}`).emit('spectator:count', { gameId, count: spectatorCount });
      }
    } catch (error) {
      logger.error('Error al unirse como espectador:', error);
      socket.emit('spectate:error', { message: 'Error al unirse como espectador' });
    }
  });

  // Espectador: salir de partida
  socket.on('game:leave-spectate', (gameId: string) => {
    socket.leave(`game:${gameId}`);
    logger.info(`Socket ${socket.id} salió de espectador de game:${gameId}`);
  });

  // Matchmaking por sockets
  handleSocketMatchmaking(io, socket);

  // Desconexión
  socket.on('disconnect', () => {
    // Eliminar del mapeo de usuarios conectados
    for (const [userId, socketId] of connectedUsers.entries()) {
      if (socketId === socket.id) {
        connectedUsers.delete(userId);
        logger.info(`Usuario ${userId} desconectado`);
        break;
      }
    }
    logger.info('Cliente desconectado:', socket.id);
  });
});

// Iniciar servidor
const PORT = process.env.PORT || DEFAULT_PORT;

async function startServer() {
  try {
    // Conectar a la base de datos
    await prisma.$connect();
    logger.info('✅ Conectado a la base de datos');

    // Iniciar servidor HTTP
    httpServer.listen(PORT, () => {
      logger.info(`🚀 Servidor corriendo en http://localhost:${PORT}`);
      logger.info(`📡 WebSocket listo para conexiones`);

      // Iniciar sweep periódico de matchmaking
      startMatchmakingSweep(io);
      logger.info(`🧹 Sweep de matchmaking activo (cada 30s)`);

      // Limpieza periódica de sesiones expiradas (cada 1 hora)
      setInterval(async () => {
        try {
          const result = await prisma.session.deleteMany({
            where: { expiresAt: { lt: new Date() } },
          });
          if (result.count > 0) {
            logger.info(`🧹 Limpieza de sesiones: ${result.count} sesiones expiradas eliminadas`);
          }
        } catch (error) {
          logger.error('Error limpiando sesiones expiradas:', error);
        }
      }, 60 * 60 * 1000); // cada 1 hora
    });
  } catch (error) {
    logger.error('Error al iniciar el servidor:', error);
    process.exit(1);
  }
}

// Manejo de cierre graceful
process.on('SIGTERM', async () => {
  logger.info('SIGTERM recibido, cerrando servidor...');
  await prisma.$disconnect();
  httpServer.close(() => {
    logger.info('Servidor cerrado');
    process.exit(0);
  });
});

startServer();

export { io };
