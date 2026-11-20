import { Request, Response } from 'express';
import { HTTP_STATUS, errorResponse } from '../utils/http-status.js';
import { prisma, connectedUsers, getIO } from '../index.js';
import logger from '../utils/logger.js';
import crypto from 'crypto';
import { pickBot } from '../bot/pool.js';
import { busyBots, startBotGame } from '../bot/driver.js';
import { NEMESIS_CHANCE } from '../bot/nemesis.js';

/** ranked: cambia el ELO. unranked: no lo cambia y sirve para desbloquear las ranked. */
export type MatchMode = 'ranked' | 'unranked';
/** Partidas unranked terminadas que hacen falta para jugar ranked. */
export const UNRANKED_TO_UNLOCK_RANKED = 5;
/** matchType de la sala según el modo (MATCHMAKED = ranked, como hasta ahora). */
const MATCH_TYPE: Record<MatchMode, string> = { ranked: 'MATCHMAKED', unranked: 'UNRANKED' };
export const parseMode = (raw: unknown): MatchMode => (raw === 'ranked' ? 'ranked' : 'unranked');
const RANKED_LOCKED_MSG = 'Juega antes partidas unranked para desbloquear las ranked';

// Cola de matchmaking: usuarios buscando partida
interface QueueEntry {
  userId: string;
  username: string;
  rating: number;
  socketId: string;
  joinedAt: number;
  mode: MatchMode;
  /**
   * Desde cuándo se le puede dar un rival automático si ninguna persona aparece
   * (entre 5 y 15 s de espera: primero siempre se intenta con jugadores reales).
   */
  botAt: number;
}

const BOT_WAIT_MIN = 5_000;
const BOT_WAIT_MAX = 15_000;
const botDeadline = (joinedAt: number) => joinedAt + BOT_WAIT_MIN + crypto.randomInt(0, BOT_WAIT_MAX - BOT_WAIT_MIN + 1);

const matchmakingQueue = new Map<string, QueueEntry>();

// Recién emparejados: una petición de búsqueda repetida que llega justo después
// (doble montaje en desarrollo, doble clic, reconexión) no debe volver a meterlos
// en la cola mientras ya están jugando.
const recentlyMatched = new Map<string, number>();
// La repetición llega en milisegundos; una búsqueda nueva a propósito (tras salir
// de la partida) no debe quedarse ignorada.
const REJOIN_COOLDOWN = 3_000;
/** Usuarios con una petición de entrada en curso (evita dos entradas en paralelo). */
const joining = new Set<string>();
const justMatched = (userId: string): boolean => {
  const at = recentlyMatched.get(userId);
  if (at === undefined) return false;
  if (Date.now() - at > REJOIN_COOLDOWN) {
    recentlyMatched.delete(userId);
    return false;
  }
  return true;
};

// Rango de rating para emparejar: empieza en ±100 y se abre 50 puntos cada
// 10 s de espera, hasta ±400 (rivales parecidos primero, sin esperas eternas).
const RATING_RANGE = 100;
const RANGE_STEP = 50;
const RANGE_STEP_EVERY = 10_000;
const MAX_RATING_RANGE = 400;
// Cada cuánto se revisa la cola buscando parejas (ms)
const MATCH_INTERVAL = 2000;
// Tiempo máximo en cola antes de ser eliminado (5 minutos)
const MAX_QUEUE_TIME = 5 * 60 * 1000;
// Intervalo del sweep de limpieza (30 segundos)
const SWEEP_INTERVAL = 30 * 1000;

/**
 * Sweep periódico: eliminar entradas expiradas o de sockets desconectados
 */
function startMatchmakingSweep(io: any) {
  // Emparejamiento continuo: antes solo se buscaba rival al entrar en la cola, así
  // que el rango ampliado nunca llegaba a aplicarse y dos jugadores con más de 100
  // puntos de diferencia esperaban hasta ser expulsados.
  setInterval(() => {
    runMatchmaking().catch((error) => logger.error('Error en el emparejamiento:', error));
  }, MATCH_INTERVAL);

  setInterval(() => {
    const now = Date.now();
    const toRemove: string[] = [];

    for (const [userId, entry] of matchmakingQueue) {
      // Eliminar si lleva más de MAX_QUEUE_TIME en la cola
      if (now - entry.joinedAt > MAX_QUEUE_TIME) {
        toRemove.push(userId);
        if (entry.socketId) {
          io.to(entry.socketId).emit('matchmaking:expired', {
            message: 'Tiempo de espera agotado, saliste de la cola'
          });
        }
        continue;
      }

      // Eliminar si el socket ya no está conectado
      const sockets = io.sockets.sockets;
      if (!sockets.get(entry.socketId)) {
        toRemove.push(userId);
      }
    }

    for (const userId of toRemove) {
      matchmakingQueue.delete(userId);
    }

    if (toRemove.length > 0) {
      logger.info(`🧹 Matchmaking sweep: ${toRemove.length} entradas limpiadas`);
    }
  }, SWEEP_INTERVAL);
}

/**
 * Exponer el sweep para que se inicie desde index.ts cuando Socket.IO esté listo
 */
export { startMatchmakingSweep, generateRoomCode };

/**
 * Agregar usuario a la cola de matchmaking
 */
export const joinQueue = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    // Verificar que el usuario existe
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Usuario no encontrado'));
    }

    if (justMatched(userId)) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Ya tienes una partida emparejada'));
    }

    // Verificar que no está ya en cola
    if (matchmakingQueue.has(userId)) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Ya estás en la cola de matchmaking'));
    }

    const socketId = connectedUsers.get(userId);
    if (!socketId) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('No estás conectado por WebSocket'));
    }

    const mode = parseMode(req.body?.mode);
    if (mode === 'ranked' && user.unrankedPlayed < UNRANKED_TO_UNLOCK_RANKED) {
      return res.status(HTTP_STATUS.FORBIDDEN).json(errorResponse(RANKED_LOCKED_MSG));
    }

    const joinedAt = Date.now();
    const entry: QueueEntry = {
      userId,
      username: user.username,
      rating: user.rating,
      socketId,
      joinedAt,
      mode,
      botAt: botDeadline(joinedAt),
    };

    matchmakingQueue.set(userId, entry);

    // Intentar encontrar match inmediatamente
    const matched = tryFindMatch(entry);
    if (matched) {
      // Match encontrado — sacar de la cola y crear sala
      await startMatch(matched.player1, matched.player2);
      return res.status(200).json({
        status: 'matched',
        message: '¡Oponente encontrado!',
        opponent: matched.player1.userId === userId ? matched.player2.username : matched.player1.username,
      });
    }

    res.status(200).json({
      status: 'queued',
      message: 'Buscando oponente...',
      position: matchmakingQueue.size,
    });
  } catch (error) {
    logger.error('Error al unirse a la cola:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al unirse a la cola'));
  }
};

/**
 * Salir de la cola de matchmaking
 */
export const leaveQueue = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    const removed = matchmakingQueue.delete(userId);
    if (!removed) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('No estás en la cola'));
    }

    res.status(200).json({ status: 'left', message: 'Saliste de la cola' });
  } catch (error) {
    logger.error('Error al salir de la cola:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al salir de la cola'));
  }
};

/**
 * Estado de la cola (para polling)
 */
export const getQueueStatus = async (req: Request, res: Response) => {
  try {
    const userId = req.user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    const inQueue = matchmakingQueue.has(userId);
    const entry = matchmakingQueue.get(userId);
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { unrankedPlayed: true, rating: true } });
    const unrankedPlayed = user?.unrankedPlayed ?? 0;

    res.status(200).json({
      inQueue,
      queueSize: matchmakingQueue.size,
      rating: entry?.rating ?? user?.rating,
      joinedAt: entry?.joinedAt,
      mode: entry?.mode,
      unrankedPlayed,
      unrankedRequired: UNRANKED_TO_UNLOCK_RANKED,
      rankedUnlocked: unrankedPlayed >= UNRANKED_TO_UNLOCK_RANKED,
    });
  } catch (error) {
    logger.error('Error al obtener estado de la cola:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al obtener estado de la cola'));
  }
};

/** Diferencia de rating que acepta un jugador según lo que lleva esperando. */
function allowedRange(entry: QueueEntry, now = Date.now()): number {
  const steps = Math.floor((now - entry.joinedAt) / RANGE_STEP_EVERY);
  return Math.min(RATING_RANGE + steps * RANGE_STEP, MAX_RATING_RANGE);
}

/**
 * Busca el mejor rival para `entry`: el de rating más cercano dentro del rango
 * (el mayor de los dos, porque quien lleva más tiempo ya aceptó rivales más
 * lejanos) y, a igualdad, el que más tiempo lleva esperando.
 */
function tryFindMatch(entry: QueueEntry): { player1: QueueEntry; player2: QueueEntry } | null {
  const now = Date.now();
  let best: QueueEntry | null = null;
  let bestDiff = Infinity;

  for (const [otherId, other] of matchmakingQueue) {
    if (otherId === entry.userId) continue;
    if (other.mode !== entry.mode) continue;

    const ratingDiff = Math.abs(other.rating - entry.rating);
    const range = Math.max(allowedRange(entry, now), allowedRange(other, now));
    if (ratingDiff > range) continue;

    if (ratingDiff < bestDiff || (ratingDiff === bestDiff && best && other.joinedAt < best.joinedAt)) {
      best = other;
      bestDiff = ratingDiff;
    }
  }

  return best ? { player1: entry, player2: best } : null;
}

/**
 * Recorre la cola (primero quien más espera) y empareja todo lo que pueda entre
 * personas. Solo quien sigue solo tras su espera (5-15 s) recibe un rival automático.
 */
async function runMatchmaking(): Promise<void> {
  const waiting = [...matchmakingQueue.values()].sort((a, b) => a.joinedAt - b.joinedAt);
  for (const entry of waiting) {
    if (!matchmakingQueue.has(entry.userId)) continue; // ya emparejado en esta vuelta
    const matched = tryFindMatch(entry);
    if (matched) await startMatch(matched.player1, matched.player2);
  }

  const now = Date.now();
  for (const entry of waiting) {
    if (matchmakingQueue.get(entry.userId) !== entry || now < entry.botAt) continue;
    await startBotMatch(entry);
  }
}

/** Partida contra un rival automático de rating parecido (sale de la cola antes de crearla). */
async function startBotMatch(entry: QueueEntry): Promise<void> {
  matchmakingQueue.delete(entry.userId);
  recentlyMatched.set(entry.userId, Date.now());
  try {
    // Unranked: a veces toca un némesis (imposible de ganar); si están ocupados, uno normal.
    const busy = busyBots();
    const wantNemesis = entry.mode === 'unranked' && Math.random() < NEMESIS_CHANCE;
    const bot = wantNemesis
      ? await pickBot(entry.rating, busy, true).catch(() => pickBot(entry.rating, busy))
      : await pickBot(entry.rating, busy);
    const botEntry: QueueEntry = {
      userId: bot.id,
      username: bot.username,
      rating: bot.rating,
      socketId: '',
      joinedAt: entry.joinedAt,
      mode: entry.mode,
      botAt: entry.botAt,
    };
    const roomId = await createMatchedRoom(entry, botEntry);
    startBotGame(roomId, bot.id, entry.rating, bot.nemesis);
  } catch (error) {
    logger.error('No se pudo crear la partida con rival automático:', error);
    recentlyMatched.delete(entry.userId);
    // Vuelve a la cola; se reintenta en unos segundos.
    if (!matchmakingQueue.has(entry.userId)) {
      matchmakingQueue.set(entry.userId, { ...entry, botAt: Date.now() + BOT_WAIT_MIN });
    }
  }
}

/**
 * Saca a la pareja de la cola ANTES de crear la sala (si no, un tercero que entrara
 * mientras se crea podía emparejarse con uno de ellos) y la devuelve si algo falla.
 */
async function startMatch(p1: QueueEntry, p2: QueueEntry): Promise<void> {
  if (!matchmakingQueue.has(p1.userId) || !matchmakingQueue.has(p2.userId)) return;
  matchmakingQueue.delete(p1.userId);
  matchmakingQueue.delete(p2.userId);
  const now = Date.now();
  recentlyMatched.set(p1.userId, now);
  recentlyMatched.set(p2.userId, now);
  try {
    await createMatchedRoom(p1, p2);
  } catch (error) {
    logger.error('No se pudo crear la sala del emparejamiento:', error);
    recentlyMatched.delete(p1.userId);
    recentlyMatched.delete(p2.userId);
    matchmakingQueue.set(p1.userId, p1);
    matchmakingQueue.set(p2.userId, p2);
  }
}

/**
 * Crear una sala para dos jugadores emparejados y notificarlos.
 */
async function createMatchedRoom(p1: QueueEntry, p2: QueueEntry): Promise<string> {
  // Determinar color basado en rating (menor rating = blancas para ventaja)
  const p1White = p1.rating <= p2.rating;
  const white = p1White ? p1 : p2;
  const black = p1White ? p2 : p1;

  // Generar código de sala
  const roomCode = await generateRoomCode();

  // Estado inicial del tablero
  const initialBoardState = JSON.stringify({
    pieces: {
      'a-1': { type: 'rook', color: 'white', hasMoved: false, position: { file: 'a', rank: 1 } },
      'b-1': { type: 'knight', color: 'white', hasMoved: false, position: { file: 'b', rank: 1 } },
      'c-1': { type: 'bishop', color: 'white', hasMoved: false, position: { file: 'c', rank: 1 } },
      'd-1': { type: 'queen', color: 'white', hasMoved: false, position: { file: 'd', rank: 1 } },
      'e-1': { type: 'king', color: 'white', hasMoved: false, position: { file: 'e', rank: 1 } },
      'f-1': { type: 'bishop', color: 'white', hasMoved: false, position: { file: 'f', rank: 1 } },
      'g-1': { type: 'knight', color: 'white', hasMoved: false, position: { file: 'g', rank: 1 } },
      'h-1': { type: 'rook', color: 'white', hasMoved: false, position: { file: 'h', rank: 1 } },
      'a-2': { type: 'pawn', color: 'white', hasMoved: false, position: { file: 'a', rank: 2 } },
      'b-2': { type: 'pawn', color: 'white', hasMoved: false, position: { file: 'b', rank: 2 } },
      'c-2': { type: 'pawn', color: 'white', hasMoved: false, position: { file: 'c', rank: 2 } },
      'd-2': { type: 'pawn', color: 'white', hasMoved: false, position: { file: 'd', rank: 2 } },
      'e-2': { type: 'pawn', color: 'white', hasMoved: false, position: { file: 'e', rank: 2 } },
      'f-2': { type: 'pawn', color: 'white', hasMoved: false, position: { file: 'f', rank: 2 } },
      'g-2': { type: 'pawn', color: 'white', hasMoved: false, position: { file: 'g', rank: 2 } },
      'h-2': { type: 'pawn', color: 'white', hasMoved: false, position: { file: 'h', rank: 2 } },
      'a-8': { type: 'rook', color: 'black', hasMoved: false, position: { file: 'a', rank: 8 } },
      'b-8': { type: 'knight', color: 'black', hasMoved: false, position: { file: 'b', rank: 8 } },
      'c-8': { type: 'bishop', color: 'black', hasMoved: false, position: { file: 'c', rank: 8 } },
      'd-8': { type: 'queen', color: 'black', hasMoved: false, position: { file: 'd', rank: 8 } },
      'e-8': { type: 'king', color: 'black', hasMoved: false, position: { file: 'e', rank: 8 } },
      'f-8': { type: 'bishop', color: 'black', hasMoved: false, position: { file: 'f', rank: 8 } },
      'g-8': { type: 'knight', color: 'black', hasMoved: false, position: { file: 'g', rank: 8 } },
      'h-8': { type: 'rook', color: 'black', hasMoved: false, position: { file: 'h', rank: 8 } },
      'a-7': { type: 'pawn', color: 'black', hasMoved: false, position: { file: 'a', rank: 7 } },
      'b-7': { type: 'pawn', color: 'black', hasMoved: false, position: { file: 'b', rank: 7 } },
      'c-7': { type: 'pawn', color: 'black', hasMoved: false, position: { file: 'c', rank: 7 } },
      'd-7': { type: 'pawn', color: 'black', hasMoved: false, position: { file: 'd', rank: 7 } },
      'e-7': { type: 'pawn', color: 'black', hasMoved: false, position: { file: 'e', rank: 7 } },
      'f-7': { type: 'pawn', color: 'black', hasMoved: false, position: { file: 'f', rank: 7 } },
      'g-7': { type: 'pawn', color: 'black', hasMoved: false, position: { file: 'g', rank: 7 } },
      'h-7': { type: 'pawn', color: 'black', hasMoved: false, position: { file: 'h', rank: 7 } },
    },
    flipped: false,
  });

  const initialCardState = JSON.stringify({
    deck: [],
    discardPile: [],
    currentCard: null,
  });

  // Crear sala de juego
  const room = await prisma.gameRoom.create({
    data: {
      roomCode,
      // Emparejamiento: sin sala de espera, la partida empieza ya para los dos.
      status: 'PLAYING',
      startedAt: new Date(),
      turnStartedAt: new Date(),
      matchType: MATCH_TYPE[p1.mode],
      player1Id: white.userId,
      player1UserId: white.userId,
      player1Name: white.username,
      player1Color: 'WHITE',
      player2Color: 'BLACK',
      player2Id: black.userId,
      player2UserId: black.userId,
      player2Name: black.username,
      boardState: initialBoardState,
      cardState: initialCardState,
      movesRemaining: 0,
      currentTurn: 'WHITE',
    },
  });

  // Remover de la cola
  matchmakingQueue.delete(white.userId);
  matchmakingQueue.delete(black.userId);

  const io = getIO();

  // Notificar a ambos jugadores
  const matchData = {
    roomId: room.id,
    roomCode: room.roomCode,
    matchType: MATCH_TYPE[p1.mode],
    mode: p1.mode,
    whitePlayer: { username: white.username, rating: white.rating },
    blackPlayer: { username: black.username, rating: black.rating },
  };

  // Notificar al jugador blanco
  if (white.socketId) {
    io.to(white.socketId).emit('matchmaking:match-found', {
      ...matchData,
      yourColor: 'WHITE',
      opponentUsername: black.username,
      opponentRating: black.rating,
      roomId: room.id,
      roomCode: room.roomCode,
    });
  }

  // Notificar al jugador negro
  if (black.socketId) {
    io.to(black.socketId).emit('matchmaking:match-found', {
      ...matchData,
      yourColor: 'BLACK',
      opponentUsername: white.username,
      opponentRating: white.rating,
      roomId: room.id,
      roomCode: room.roomCode,
    });
  }

  logger.info(
    `🎯 Match ${p1.mode}: ${white.username} (${white.rating}) vs ${black.username} (${black.rating}) — Sala ${roomCode}` +
      (!white.socketId || !black.socketId ? ' · rival automático' : '')
  );
  return room.id;
}

/**
 * Generar código único de 3 dígitos para una sala
 */
async function generateRoomCode(): Promise<string> {
  let code = '';
  let isUnique = false;
  let attempts = 0;
  const MAX_ATTEMPTS = 100;

  while (!isUnique && attempts < MAX_ATTEMPTS) {
    code = String(crypto.randomInt(100, 1000));
    const existing = await prisma.gameRoom.findUnique({
      where: { roomCode: code },
    });
    if (!existing) {
      isUnique = true;
    }
    attempts++;
  }

  if (!isUnique) {
    throw new Error('No se pudo generar un código de sala único después de múltiples intentos');
  }

  return code;
}

/**
 * Socket: cuando un jugador se une a la cola
 */
export function handleSocketMatchmaking(io: any, socket: any) {
  // Unirse a la cola de matchmaking
  socket.on('matchmaking:join', async (payload?: { mode?: string }) => {
    try {
      // Identidad y rating salen del token y de la base de datos, nunca de lo que
      // envía el cliente (se podía suplantar a otro o inventarse el rating).
      const userId: string | undefined = (socket as any).userId;
      if (!userId) {
        socket.emit('matchmaking:error', { error: 'Inicia sesión para buscar partida' });
        return;
      }

      if (justMatched(userId) || joining.has(userId)) {
        logger.info(`↩️ Búsqueda repetida ignorada: ${userId}`);
        return;
      }

      const mode = parseMode(payload?.mode);
      joining.add(userId);
      let user: { username: string; rating: number; unrankedPlayed: number } | null;
      try {
        user = await prisma.user.findUnique({
          where: { id: userId },
          select: { username: true, rating: true, unrankedPlayed: true },
        });
      } finally {
        joining.delete(userId);
      }
      if (!user) {
        socket.emit('matchmaking:error', { error: 'Usuario no encontrado' });
        return;
      }
      if (mode === 'ranked' && user.unrankedPlayed < UNRANKED_TO_UNLOCK_RANKED) {
        socket.emit('matchmaking:error', {
          error: RANKED_LOCKED_MSG,
          code: 'RANKED_LOCKED',
          unrankedPlayed: user.unrankedPlayed,
          unrankedRequired: UNRANKED_TO_UNLOCK_RANKED,
        });
        return;
      }
      // Pudo emparejarse mientras se consultaba la base de datos.
      if (justMatched(userId)) return;

      // Volver a entrar (otra pestaña, reconexión): se actualiza el socket y se
      // conserva el tiempo de espera (si sigue en el mismo modo).
      const previous = matchmakingQueue.get(userId);
      const keep = previous && previous.mode === mode ? previous : undefined;
      const joinedAt = keep?.joinedAt ?? Date.now();
      const entry: QueueEntry = {
        userId,
        username: user.username,
        rating: user.rating,
        socketId: socket.id,
        joinedAt,
        mode,
        botAt: keep?.botAt ?? botDeadline(joinedAt),
      };

      matchmakingQueue.set(userId, entry);
      socket.emit('matchmaking:queued', { position: matchmakingQueue.size, rating: user.rating });
      logger.info(`🔎 ${user.username} (${user.rating}) busca partida ${mode} · en cola: ${matchmakingQueue.size}`);

      // Intentar match ya (si no, lo hará el ciclo periódico)
      const matched = tryFindMatch(entry);
      if (matched) await startMatch(matched.player1, matched.player2);
    } catch (error) {
      logger.error('Error al entrar en la cola:', error);
      socket.emit('matchmaking:error', { error: 'Error al buscar partida' });
    }
  });

  // Salir de la cola (solo la propia entrada)
  socket.on('matchmaking:leave', () => {
    const userId: string | undefined = (socket as any).userId;
    const removed = !!userId && matchmakingQueue.delete(userId);
    if (removed) {
      socket.emit('matchmaking:left', { message: 'Saliste de la cola' });
    }
  });

  // Notificar al desconectarse si está en cola
  socket.on('disconnect', () => {
    for (const [userId, entry] of matchmakingQueue) {
      if (entry.socketId === socket.id) {
        matchmakingQueue.delete(userId);
        break;
      }
    }
  });
}
