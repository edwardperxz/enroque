import { Request, Response } from 'express';
import { HTTP_STATUS, errorResponse } from '../utils/http-status.js';
import { z } from 'zod';
import { prisma, getIO, connectedUsers } from '../index.js';
import logger from '../utils/logger.js';
import { createNotification } from './notification-controller.js';
import { generateRoomCode } from './matchmaking-controller.js';

// Esquema para crear torneo
const createTournamentSchema = z.object({
  name: z.string().min(3).max(100),
  description: z.string().max(500).optional(),
  format: z.enum(['SINGLE_ELIMINATION']).default('SINGLE_ELIMINATION'),
  maxPlayers: z.number().min(2).max(32).default(8),
});

/**
 * GET /api/tournaments
 * Listar torneos activos
 */
export const getTournaments = async (req: Request, res: Response) => {
  try {
    const tournaments = await prisma.tournament.findMany({
      where: {
        status: { in: ['REGISTRATION', 'IN_PROGRESS'] },
      },
      include: {
        _count: {
          select: { participants: true },
        },
        creator: {
          select: { username: true },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const result = tournaments.map(t => ({
      ...t,
      playerCount: t._count.participants,
    }));

    res.json({ tournaments: result });
  } catch (error: any) {
    logger.error('Error getting tournaments:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al obtener torneos'));
  }
};

/**
 * GET /api/tournaments/:id
 * Obtener detalles de un torneo
 */
export const getTournament = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const tournament = await prisma.tournament.findUnique({
      where: { id },
      include: {
        participants: {
          include: {
            user: {
              select: { id: true, username: true, rating: true },
            },
          },
          orderBy: { seed: 'asc' },
        },
        matches: {
          orderBy: [{ round: 'asc' }, { matchNumber: 'asc' }],
        },
        creator: {
          select: { username: true },
        },
      },
    });

    if (!tournament) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Torneo no encontrado'));
    }

    res.json({ tournament });
  } catch (error: any) {
    logger.error('Error getting tournament:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al obtener torneo'));
  }
};

/**
 * POST /api/tournaments
 * Crear torneo
 */
export const createTournament = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    const validation = createTournamentSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(400).json({
        error: 'Datos inválidos',
        details: validation.error.issues,
      });
    }

    const { name, description, format, maxPlayers } = validation.data;

    const tournament = await prisma.tournament.create({
      data: {
        name,
        description,
        format,
        maxPlayers,
        createdBy: userId,
      },
      include: {
        creator: { select: { username: true } },
      },
    });

    res.status(HTTP_STATUS.CREATED).json({ tournament });
  } catch (error: any) {
    logger.error('Error creating tournament:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al crear torneo'));
  }
};

/**
 * POST /api/tournaments/:id/join
 * Unirse a un torneo
 */
export const joinTournament = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    const { id } = req.params;

    const tournament = await prisma.tournament.findUnique({
      where: { id },
      include: { _count: { select: { participants: true } } },
    });

    if (!tournament) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Torneo no encontrado'));
    }

    if (tournament.status !== 'REGISTRATION') {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('El torneo ya no está en registro'));
    }

    if (tournament._count.participants >= tournament.maxPlayers) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('El torneo está lleno'));
    }

    // Verificar que no se haya unido ya
    const existing = await prisma.tournamentParticipant.findUnique({
      where: {
        tournamentId_userId: { tournamentId: id, userId },
      },
    });

    if (existing) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Ya estás inscrito en este torneo'));
    }

    const participant = await prisma.tournamentParticipant.create({
      data: {
        tournamentId: id,
        userId,
        seed: tournament._count.participants + 1,
      },
      include: {
        user: { select: { id: true, username: true, rating: true } },
      },
    });

    res.json({ participant });
  } catch (error: any) {
    logger.error('Error joining tournament:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al unirse al torneo'));
  }
};

/**
 * POST /api/tournaments/:id/start
 * Iniciar torneo (generar bracket) — solo el creador
 */
export const startTournament = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    const { id } = req.params;

    const tournament = await prisma.tournament.findUnique({
      where: { id },
      include: {
        participants: { orderBy: { seed: 'asc' } },
      },
    });

    if (!tournament) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Torneo no encontrado'));
    }

    if (tournament.createdBy !== userId) {
      return res.status(HTTP_STATUS.FORBIDDEN).json(errorResponse('Solo el creador puede iniciar el torneo'));
    }

    if (tournament.status !== 'REGISTRATION') {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('El torneo ya fue iniciado'));
    }

    if (tournament.participants.length < 2) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Se necesitan al menos 2 jugadores'));
    }

    // Generar bracket de eliminación simple
    const participants = tournament.participants;
    const playerCount = participants.length;

    // Calcular tamaño del bracket (potencia de 2)
    const bracketSize = Math.pow(2, Math.ceil(Math.log2(playerCount)));

    // Crear array de jugadores con byes
    const bracket: (typeof participants[0] | null)[] = new Array(bracketSize).fill(null);

    // Sembrar jugadores (si no hay enough, los primeros tienen bye)
    for (let i = 0; i < playerCount; i++) {
      bracket[i] = participants[i];
    }

    // Generar partidas de la primera ronda
    const firstRoundMatches: Array<{
      tournamentId: string;
      round: number;
      matchNumber: number;
      player1Id: string | null;
      player2Id: string | null;
      winnerId: string | null;
      status: string;
    }> = [];
    const totalRounds = Math.log2(bracketSize);
    let matchNumber = 1;

    for (let i = 0; i < bracketSize / 2; i++) {
      const player1 = bracket[i];
      const player2 = bracket[bracketSize - 1 - i];

      let status = 'PENDING';
      let winnerId: string | null = null;

      // Si un lado está vacío, el otro tiene BYE
      if (!player1 && player2) {
        status = 'BYE';
        winnerId = player2.userId;
        // Marcar participante como avanzando automáticamente
      } else if (player1 && !player2) {
        status = 'BYE';
        winnerId = player1.userId;
      }

      firstRoundMatches.push({
        tournamentId: id,
        round: 1,
        matchNumber: matchNumber++,
        player1Id: player1?.userId || null,
        player2Id: player2?.userId || null,
        winnerId,
        status,
      });
    }

    // Crear todas las partidas del bracket (vacías para rondas posteriores)
    const allMatches = [...firstRoundMatches];

    for (let round = 2; round <= totalRounds; round++) {
      const matchesInRound = bracketSize / Math.pow(2, round);
      for (let i = 0; i < matchesInRound; i++) {
        allMatches.push({
          tournamentId: id,
          round,
          matchNumber: matchNumber++,
          player1Id: null,
          player2Id: null,
          winnerId: null,
          status: 'PENDING',
        });
      }
    }

    await prisma.$transaction(async (tx) => {
      // Actualizar torneo
      await tx.tournament.update({
        where: { id },
        data: {
          status: 'IN_PROGRESS',
          currentRound: 1,
          startDate: new Date(),
        },
      });

      // Crear todas las partidas
      await tx.tournamentMatch.createMany({
        data: allMatches,
      });

      // Procesar BYEs: avanzar jugadores automáticamente
      const byeMatches = firstRoundMatches.filter(m => m.status === 'BYE');
      for (const byeMatch of byeMatches) {
        if (byeMatch.winnerId) {
          // Encontrar la partida siguiente y asignar el ganador
          const nextMatchRound = 2;
          const nextMatchNumber = Math.ceil(byeMatch.matchNumber / 2);

          if (nextMatchRound <= totalRounds) {
            const isPlayer1Slot = byeMatch.matchNumber % 2 === 1;
            await tx.tournamentMatch.updateMany({
              where: {
                tournamentId: id,
                round: nextMatchRound,
                matchNumber: nextMatchNumber,
              },
              data: isPlayer1Slot
                ? { player1Id: byeMatch.winnerId }
                : { player2Id: byeMatch.winnerId },
            });
          }
        }
      }
    });

    const updatedTournament = await prisma.tournament.findUnique({
      where: { id },
      include: {
        participants: {
          include: { user: { select: { id: true, username: true, rating: true } } },
        },
        matches: { orderBy: [{ round: 'asc' }, { matchNumber: 'asc' }] },
      },
    });

    // Notificar a todos los participantes
    const io = getIO();
    for (const p of participants) {
      const socketId = connectedUsers.get(p.userId);
      if (socketId) {
        io.to(socketId).emit('tournament:started', {
          tournamentId: id,
          tournamentName: tournament.name,
        });
      }
    }

    res.json({ tournament: updatedTournament });
  } catch (error: any) {
    logger.error('Error starting tournament:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al iniciar torneo'));
  }
};

/**
 * POST /api/tournaments/:id/matches/:matchId/start
 * Iniciar partida de torneo (crear sala)
 */
export const startMatch = async (req: Request, res: Response) => {
  try {
    const { id, matchId } = req.params;

    const match = await prisma.tournamentMatch.findUnique({
      where: { id: matchId },
    });

    if (!match) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Partida no encontrada'));
    }

    if (match.tournamentId !== id) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('La partida no pertenece a este torneo'));
    }

    if (match.status !== 'PENDING') {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('La partida ya está en curso o finalizada'));
    }

    if (!match.player1Id || !match.player2Id) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Ambos jugadores deben estar asignados'));
    }

    // Crear sala de juego (código único: roomCode es @unique en la BD)
    const roomCode = await generateRoomCode();

    // Estado inicial del tablero (formato completo consistente con matchmaking y salas)
    const boardState = JSON.stringify({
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

    const cardState = JSON.stringify({
      players: [
        { hand: [], color: null },
        { hand: [], color: null },
      ],
      deck: [],
      discard: [],
    });

    const room = await prisma.gameRoom.create({
      data: {
        roomCode,
        status: 'WAITING',
        matchType: 'MATCHMAKED',
        player1Id: match.player1Id,
        player2Id: match.player2Id,
        // userId reales: validan quién mueve y hacen que la partida cuente (rating/historial)
        player1UserId: match.player1Id,
        player2UserId: match.player2Id,
        player1Name: (await prisma.user.findUnique({ where: { id: match.player1Id }, select: { username: true } }))?.username || 'Jugador 1',
        player2Name: (await prisma.user.findUnique({ where: { id: match.player2Id }, select: { username: true } }))?.username || 'Jugador 2',
        currentTurn: 'WHITE',
        boardState,
        cardState,
        movesRemaining: 1,
      },
    });

    // Actualizar partida del torneo
    await prisma.tournamentMatch.update({
      where: { id: matchId },
      data: {
        roomCode,
        status: 'IN_PROGRESS',
        startedAt: new Date(),
      },
    });

    // Notificar a los jugadores (notificación persistente con enlace a la sala + evento en vivo)
    for (const pid of [match.player1Id, match.player2Id]) {
      await createNotification(pid!, 'game_invite', 'Tu partida de torneo está lista', `/rooms/${roomCode}/waiting`);
    }
    const io = getIO();
    for (const pid of [match.player1Id, match.player2Id]) {
      const socketId = connectedUsers.get(pid!);
      if (socketId) {
        io.to(socketId).emit('tournament:match-ready', {
          tournamentId: id,
          matchId,
          roomCode,
        });
      }
    }

    res.json({ roomCode, matchId });
  } catch (error: any) {
    logger.error('Error starting match:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al iniciar partida'));
  }
};

/**
 * POST /api/tournaments/:id/matches/:matchId/result
 * Reportar resultado de partida de torneo
 */
export const reportMatchResult = async (req: Request, res: Response) => {
  try {
    const { id, matchId } = req.params;
    const { winnerId } = req.body;

    if (!winnerId) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Se requiere el ID del ganador'));
    }

    const match = await prisma.tournamentMatch.findUnique({
      where: { id: matchId },
    });

    if (!match) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Partida no encontrada'));
    }

    if (match.status !== 'IN_PROGRESS') {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('La partida no está en curso'));
    }

    // Verificar que el ganador sea uno de los jugadores
    if (match.player1Id !== winnerId && match.player2Id !== winnerId) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('El ganador debe ser uno de los jugadores'));
    }

    const loserId = match.player1Id === winnerId ? match.player2Id : match.player1Id;

    await prisma.$transaction(async (tx) => {
      // Actualizar partida actual
      await tx.tournamentMatch.update({
        where: { id: matchId },
        data: {
          winnerId,
          status: 'FINISHED',
          finishedAt: new Date(),
        },
      });

      // Actualizar stats de participantes
      await tx.tournamentParticipant.updateMany({
        where: { tournamentId: id, userId: winnerId },
        data: { wins: { increment: 1 } },
      });

      if (loserId) {
        await tx.tournamentParticipant.updateMany({
          where: { tournamentId: id, userId: loserId },
          data: { losses: { increment: 1 }, eliminated: true, eliminatedAt: new Date() },
        });
      }

      // Avanzar ganador a la siguiente ronda
      const nextRound = match.round + 1;
      const nextMatchNumber = Math.ceil(match.matchNumber / 2);
      const isPlayer1Slot = match.matchNumber % 2 === 1;

      // Actualizar la partida siguiente con el ganador
      await tx.tournamentMatch.updateMany({
        where: {
          tournamentId: id,
          round: nextRound,
          matchNumber: nextMatchNumber,
        },
        data: isPlayer1Slot
          ? { player1Id: winnerId }
          : { player2Id: winnerId },
      });

      // Verificar si esta era la final
      const tournament = await tx.tournament.findUnique({
        where: { id },
      });

      const totalRounds = Math.log2(Math.pow(2, Math.ceil(Math.log2(tournament!.maxPlayers))));

      if (match.round >= totalRounds || nextRound > totalRounds) {
        // Torneo finalizado
        await tx.tournament.update({
          where: { id },
          data: {
            status: 'FINISHED',
            endDate: new Date(),
          },
        });
      }
    });

    const updatedTournament = await prisma.tournament.findUnique({
      where: { id },
      include: {
        matches: { orderBy: [{ round: 'asc' }, { matchNumber: 'asc' }] },
        participants: {
          include: { user: { select: { id: true, username: true, rating: true } } },
        },
      },
    });

    res.json({ tournament: updatedTournament });
  } catch (error: any) {
    logger.error('Error reporting match result:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al reportar resultado'));
  }
};

/**
 * DELETE /api/tournaments/:id
 * Cancelar torneo (solo creador, solo en registro)
 */
export const cancelTournament = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    const { id } = req.params;

    const tournament = await prisma.tournament.findUnique({
      where: { id },
    });

    if (!tournament) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Torneo no encontrado'));
    }

    if (tournament.createdBy !== userId) {
      return res.status(HTTP_STATUS.FORBIDDEN).json(errorResponse('Solo el creador puede cancelar'));
    }

    if (tournament.status !== 'REGISTRATION') {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('No se puede cancelar un torneo iniciado'));
    }

    await prisma.tournament.delete({
      where: { id },
    });

    res.json({ message: 'Torneo cancelado' });
  } catch (error: any) {
    logger.error('Error cancelling tournament:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al cancelar torneo'));
  }
};
