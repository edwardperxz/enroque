import { Request, Response } from 'express';
import { HTTP_STATUS, errorResponse } from '../utils/http-status.js';
import { prisma, connectedUsers, getIO } from '../index.js';
import logger from '../utils/logger.js';
import crypto from 'crypto';

// Cola de matchmaking: usuarios buscando partida
interface QueueEntry {
  userId: string;
  username: string;
  rating: number;
  socketId: string;
  joinedAt: number;
}

const matchmakingQueue = new Map<string, QueueEntry>();

// Rango de rating para emparejar (±100)
const RATING_RANGE = 100;
// Tiempo mínimo en cola antes de ampliar rango (ms)
const EXPAND_AFTER = 15000;
// Tiempo máximo en cola antes de ser eliminado (5 minutos)
const MAX_QUEUE_TIME = 5 * 60 * 1000;
// Intervalo del sweep de limpieza (30 segundos)
const SWEEP_INTERVAL = 30 * 1000;

/**
 * Sweep periódico: eliminar entradas expiradas o de sockets desconectados
 */
function startMatchmakingSweep(io: any) {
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
export { startMatchmakingSweep };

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

    // Verificar que no está ya en cola
    if (matchmakingQueue.has(userId)) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Ya estás en la cola de matchmaking'));
    }

    const socketId = connectedUsers.get(userId);
    if (!socketId) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('No estás conectado por WebSocket'));
    }

    const entry: QueueEntry = {
      userId,
      username: user.username,
      rating: user.rating,
      socketId,
      joinedAt: Date.now(),
    };

    matchmakingQueue.set(userId, entry);

    // Intentar encontrar match inmediatamente
    const matched = tryFindMatch(entry);
    if (matched) {
      // Match encontrado — limpiar cola y crear sala
      await createMatchedRoom(matched.player1, matched.player2);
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

    res.status(200).json({
      inQueue,
      queueSize: matchmakingQueue.size,
      rating: entry?.rating,
      joinedAt: entry?.joinedAt,
    });
  } catch (error) {
    logger.error('Error al obtener estado de la cola:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al obtener estado de la cola'));
  }
};

/**
 * Intentar encontrar un match para un usuario en la cola.
 * Busca por rating相近 primero, luego expande el rango.
 */
function tryFindMatch(entry: QueueEntry): { player1: QueueEntry; player2: QueueEntry } | null {
  const now = Date.now();
  const timeInQueue = now - entry.joinedAt;
  const expandRange = timeInQueue > EXPAND_AFTER ? RATING_RANGE * 2 : RATING_RANGE;

  for (const [otherId, other] of matchmakingQueue) {
    if (otherId === entry.userId) continue;

    const ratingDiff = Math.abs(other.rating - entry.rating);
    if (ratingDiff <= expandRange) {
      return { player1: entry, player2: other };
    }
  }

  return null;
}

/**
 * Crear una sala para dos jugadores emparejados y notificarlos.
 */
async function createMatchedRoom(p1: QueueEntry, p2: QueueEntry) {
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
      status: 'WAITING',
      matchType: 'MATCHMAKED',
      player1Id: white.userId,
      player1UserId: white.userId,
      player1Name: white.username,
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
    matchType: 'MATCHMAKED',
    opponent: white.userId === black.userId ? white.username : black.username,
    playerColor: white.userId === black.userId ? 'WHITE' : 'BLACK',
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

  logger.info(`🎯 Match encontrado: ${white.username} (${white.rating}) vs ${black.username} (${black.rating}) — Sala ${roomCode}`);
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
  socket.on('matchmaking:join', async (data: { userId: string; username: string; rating: number }) => {
    const { userId, username, rating } = data;

    if (matchmakingQueue.has(userId)) {
      socket.emit('matchmaking:error', { error: 'Ya estás en la cola' });
      return;
    }

    const entry: QueueEntry = {
      userId,
      username,
      rating,
      socketId: socket.id,
      joinedAt: Date.now(),
    };

    matchmakingQueue.set(userId, entry);
    socket.emit('matchmaking:queued', { position: matchmakingQueue.size, rating });

    // Intentar match
    const matched = tryFindMatch(entry);
    if (matched) {
      await createMatchedRoom(matched.player1, matched.player2);
    }
  });

  // Salir de la cola
  socket.on('matchmaking:leave', (data: { userId: string }) => {
    const { userId } = data;
    const removed = matchmakingQueue.delete(userId);
    if (removed) {
      socket.emit('matchmaking:left', { message: 'Saliste de la cola' });
    }
  });

  // Notificar al desconectarse si está en cola
  const originalDisconnect = socket.listeners('disconnect');
  socket.on('disconnect', () => {
    for (const [userId, entry] of matchmakingQueue) {
      if (entry.socketId === socket.id) {
        matchmakingQueue.delete(userId);
        break;
      }
    }
  });
}
