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
import { resumeBotGames } from './bot/driver.js';
import { startEmptyRoomReaper } from './utils/empty-room-reaper.js';
import { startGameSweeper } from './utils/game-sweeper.js';
import logger from './utils/logger.js';
import type { SocketContext } from './sockets/context.js';
import { registerInvites } from './sockets/invites.js';
import { registerGameHandlers } from './sockets/game-handlers.js';
import { registerChat } from './sockets/chat.js';
import { registerSpectate } from './sockets/spectate.js';
import { registerRematch } from './sockets/rematch.js';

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
startEmptyRoomReaper(io);
startGameSweeper();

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
      socket.data.userId = payload.userId;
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

  const ctx: SocketContext = { connectedUsers, rateLimitCheck };

  // Invitaciones, partida, chat y espectadores (src/sockets/)
  registerInvites(io, socket, ctx);
  registerGameHandlers(io, socket, ctx);
  registerChat(io, socket, ctx);
  registerSpectate(io, socket, ctx);
  registerRematch(io, socket, ctx);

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

      // Partidas contra rivales automáticos que seguían en curso antes del reinicio
      resumeBotGames().catch((error) => logger.error('Error al reanudar partidas automáticas:', error));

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
