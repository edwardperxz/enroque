import { Router } from 'express';
import { prisma } from '../index.js';
import { z } from 'zod';
import { io } from '../index.js';
import { HTTP_STATUS, errorResponse } from '../utils/http-status.js';
import { ROOM_CODE_MIN, ROOM_CODE_MAX } from '../config/constants.js';
import { ROOM_STATUS } from '../config/constants.js';
import crypto from 'crypto';
import { getOptionalUser } from '../utils/auth.js';

const router = Router();

// Función para generar código de 3 dígitos único (criptográficamente seguro)
export const generateRoomCode = async (): Promise<string> => {
  let code = '';
  let isUnique = false;
  let attempts = 0;
  const MAX_ATTEMPTS = 100;

  while (!isUnique && attempts < MAX_ATTEMPTS) {
    // Generar código de 3 dígitos (100-999) usando crypto para mayor seguridad
    code = String(crypto.randomInt(ROOM_CODE_MIN, ROOM_CODE_MAX + 1));

    // Verificar si ya existe
    const existing = await prisma.gameRoom.findUnique({
      where: { roomCode: code }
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
};

/** Estado inicial de tablero de una sala nueva (también lo usa la revancha). */
export const buildInitialBoardState = (): string => {
    // Estado inicial del tablero
    // NOTA: Las keys usan formato 'file-rank' (con guión) para coincidir con el cliente
  return JSON.stringify({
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
        'h-7': { type: 'pawn', color: 'black', hasMoved: false, position: { file: 'h', rank: 7 } }
      },
      flipped: false
    });
};

export const INITIAL_CARD_STATE = JSON.stringify({ deck: [], discardPile: [], currentCard: null });

// Crear nueva sala
router.post('/create', async (req, res, next) => {
  try {
    const { playerName, playerColor } = req.body;
    // Usuario registrado (si hay token): la sala queda a su nombre y la partida cuenta para su
    // historial y rating. Los invitados siguen identificándose por IP.
    const authUser = getOptionalUser(req);

    // Normalizar color: el creador elige white, black o random
    const rawColor = (playerColor || 'white').toLowerCase();
    const chosenColor = rawColor === 'random'
      ? (Math.random() > 0.5 ? 'white' : 'black')
      : rawColor;
    const player1Color = chosenColor === 'black' ? 'BLACK' : 'WHITE';
    const player2Color = chosenColor === 'black' ? 'WHITE' : 'BLACK';

    // Generar código único de 3 dígitos
    const roomCode = await generateRoomCode();

    const initialBoardState = buildInitialBoardState();
    const initialCardState = INITIAL_CARD_STATE;

    // Crear sala
    const room = await prisma.gameRoom.create({
      data: {
        roomCode,
        status: ROOM_STATUS.WAITING,
        player1Id: authUser?.userId || req.ip || 'anonymous',
        player1UserId: authUser?.userId ?? null,
        player1Name: authUser?.username || playerName || 'Jugador 1',
        player1Color,
        player2Color,
        boardState: initialBoardState,
        cardState: initialCardState,
        movesRemaining: 0
      }
    });

    res.status(HTTP_STATUS.CREATED).json({
      roomId: room.id,
      roomCode: room.roomCode,
      playerColor: player1Color,
      message: 'Sala creada exitosamente'
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al crear la sala'));
  }
});

// Unirse a una sala existente
router.post('/join', async (req, res, next) => {
  try {
    const { roomCode, playerName } = req.body;
    const authUser = getOptionalUser(req);

    if (!roomCode || typeof roomCode !== 'string' || !/^\d{3}$/.test(roomCode)) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Código de sala inválido. Debe ser un número de 3 dígitos.'));
    }

    // Buscar sala
    const room = await prisma.gameRoom.findUnique({
      where: { roomCode }
    });

    if (!room) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Sala no encontrada. Verifica el código e intenta de nuevo.'));
    }

    // Un participante que vuelve a entrar (p. ej. el creador) no ocupa la otra plaza
    if (authUser && (room.player1UserId === authUser.userId || room.player2UserId === authUser.userId)) {
      const isP1 = room.player1UserId === authUser.userId;
      return res.json({
        roomId: room.id,
        roomCode: room.roomCode,
        playerColor: isP1 ? room.player1Color : room.player2Color || 'BLACK',
        alreadyInRoom: true,
        message: 'Ya formas parte de esta sala'
      });
    }

    // Verificar que la sala esté activa y esperando
    if (room.status !== ROOM_STATUS.WAITING) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse(
        room.status === ROOM_STATUS.PLAYING
          ? 'La partida ya está en curso.'
          : room.status === ROOM_STATUS.FINISHED
          ? 'La partida ya terminó.'
          : 'La sala no está disponible.'
      ));
    }

    // Verificar que haya espacio disponible
    if (room.player2Id) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('La sala ya está llena (2 jugadores máx).'));
    }

    // Unirse a la sala
    const updatedRoom = await prisma.gameRoom.update({
      where: { roomCode },
      data: {
        player2Id: authUser?.userId || req.ip || 'anonymous',
        player2UserId: authUser?.userId ?? null,
        player2Name: authUser?.username || playerName || 'Jugador 2',
        status: ROOM_STATUS.PLAYING,
        startedAt: new Date()
      }
    });

    // Emitir evento WebSocket para notificar al primer jugador
    io.to(`game:${updatedRoom.id}`).emit('player:joined', {
      roomId: updatedRoom.id,
      roomCode: updatedRoom.roomCode,
      player2Name: updatedRoom.player2Name,
      status: ROOM_STATUS.PLAYING
    });

    // También emitir a la sala por código
    io.to(`game:${updatedRoom.id}`).emit('player:joined', {
      roomId: updatedRoom.id,
      roomCode: updatedRoom.roomCode,
      player2Name: updatedRoom.player2Name,
      status: ROOM_STATUS.PLAYING
    });

    // Obtener el estado completo y enviarlo a todos en la sala
    const fullRoom = await prisma.gameRoom.findUnique({
      where: { id: updatedRoom.id },
      include: {
        moves: {
          orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }]
        }
      }
    });

    if (fullRoom) {
      io.to(`game:${updatedRoom.id}`).emit('game:state', {
        gameId: updatedRoom.id,
        state: fullRoom
      });
      io.to(`game:${updatedRoom.id}`).emit('game:state', {
        gameId: updatedRoom.id,
        state: fullRoom
      });
    }

    res.json({
      roomId: updatedRoom.id,
      roomCode: updatedRoom.roomCode,
      playerColor: updatedRoom.player2Color || 'BLACK',
      message: 'Te has unido a la sala exitosamente'
    });
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse("Error interno del servidor"));
  }
});

// Obtener lista de salas disponibles
router.get('/available', async (req, res, next) => {
  try {
    const rooms = await prisma.gameRoom.findMany({
      where: {
        status: ROOM_STATUS.WAITING,
        player2Id: null // Solo salas que esperan segundo jugador
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: {
        id: true,
        roomCode: true,
        player1Name: true,
        createdAt: true
      }
    });

    res.json(rooms);
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse("Error interno del servidor"));
  }
});

// Obtener información de una sala
router.get('/:roomCode', async (req, res, next) => {
  try {
    const { roomCode } = req.params;

    const room = await prisma.gameRoom.findUnique({
      where: { roomCode },
      include: {
        moves: {
          orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }]
        }
      }
    });

    if (!room) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Sala no encontrada'));
    }

    res.json(room);
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse("Error interno del servidor"));
  }
});

// Obtener historial de chat de una partida
router.get('/:roomId/chat', async (req, res, next) => {
  try {
    const { roomId } = req.params;

    const messages = await prisma.chatMessage.findMany({
      where: { roomId },
      orderBy: { timestamp: 'asc' },
      take: 100, // Últimos 100 mensajes
    });

    res.json(messages);
  } catch (error) {
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse("Error interno del servidor"));
  }
});

export default router;
