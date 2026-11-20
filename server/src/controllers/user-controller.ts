import { Request, Response } from 'express';
import { finishIfOver } from '../utils/game-finalizer.js';
import { z } from 'zod';
import { HTTP_STATUS, errorResponse } from '../utils/http-status.js';
import { prisma, connectedUsers } from '../index.js';
import { USERNAME_MIN_LENGTH, USERNAME_MAX_LENGTH } from '../config/constants.js';
import logger from '../utils/logger.js';
import { verifyAccessToken } from '../utils/jwt.js';
import { dayStreakInfo } from '../utils/day-streak.js';

// Schema de validación para actualización de perfil
const updateProfileSchema = z.object({
  username: z.string().min(USERNAME_MIN_LENGTH, 'El nombre de usuario debe tener al menos 3 caracteres')
    .max(USERNAME_MAX_LENGTH, 'El nombre de usuario no puede exceder 20 caracteres')
    .regex(/^[a-zA-Z0-9_]+$/, 'El nombre de usuario solo puede contener letras, números y guiones bajos')
    .optional(),
  email: z.string().trim().toLowerCase().email('Email inválido').optional(),
});

/**
 * GET /api/users/me
 * Returns the authenticated user's profile with stats
 */
export const getMyProfile = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        username: true,
        email: true,
        rating: true,
        gamesPlayed: true,
        gamesWon: true,
        gamesLost: true,
        ratingPeak: true,
        createdAt: true,
        dayStreak: true,
        bestDayStreak: true,
        lastPlayedDay: true,
      }
    });

    if (!user) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Usuario no encontrado'));
    }

    const gamesDrawn = user.gamesPlayed - user.gamesWon - user.gamesLost;
    const winRate = user.gamesPlayed > 0
      ? Math.round((user.gamesWon / user.gamesPlayed) * 100)
      : 0;

    // Streak tracking: calcular racha actual y mejor racha
    const recentMatches = await prisma.matchHistory.findMany({
      where: {
        OR: [{ player1Id: userId }, { player2Id: userId }],
      },
      orderBy: { playedAt: 'desc' },
      take: 50,
    });

    let currentStreak = 0;
    let bestStreak = 0;
    let tempStreak = 0;

    // Current streak (from most recent backwards)
    for (const match of recentMatches) {
      const won = match.winnerId === userId;
      if (won) {
        currentStreak++;
      } else {
        break;
      }
    }

    // Best streak
    for (const match of [...recentMatches].reverse()) {
      const won = match.winnerId === userId;
      if (won) {
        tempStreak++;
        if (tempStreak > bestStreak) bestStreak = tempStreak;
      } else {
        tempStreak = 0;
      }
    }

    // Total captures
    const totalCaptures = await prisma.move.count({
      where: { userId, captured: { not: null } },
    });

    // King captures
    const totalKingCaptures = await prisma.move.count({
      where: { userId, captured: 'king' },
    });

    // Favorite piece (most moved piece type)
    const pieceMoves = await prisma.move.groupBy({
      by: ['pieceType'],
      where: { userId, pieceType: { not: null } },
      _count: { pieceType: true },
      orderBy: { _count: { pieceType: 'desc' } },
      take: 1,
    });
    const favoritePiece = pieceMoves.length > 0 && pieceMoves[0].pieceType
      ? pieceMoves[0].pieceType
      : '—';

    const { dayStreak: _ds, bestDayStreak: _bds, lastPlayedDay: _lpd, ...publicUser } = user;
    res.json({
      ...publicUser,
      ...dayStreakInfo(user),
      gamesDrawn,
      winRate,
      currentStreak,
      bestStreak,
      totalCaptures,
      totalKingCaptures,
      favoritePiece,
    });
  } catch (error: any) {
    logger.error('Error getting profile:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al obtener perfil'));
  }
};

/**
 * PUT /api/users/me
 * Update user profile
 */
export const updateMyProfile = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    // Validar datos de entrada con Zod
    const validation = updateProfileSchema.safeParse(req.body);
    if (!validation.success) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Datos inválidos', validation.error.issues));
    }

    const { username, email } = validation.data;
    const updates: any = {};

    if (username) updates.username = username;
    if (email) updates.email = email;

    // Si no hay campos para actualizar, devolver el usuario actual
    if (Object.keys(updates).length === 0) {
      const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          username: true,
          email: true,
          rating: true,
          gamesPlayed: true,
          gamesWon: true,
          gamesLost: true,
          ratingPeak: true,
          createdAt: true,
        }
      });
      return res.json(user);
    }

    // Verificar que el nuevo email no esté en uso
    if (email) {
      const existingEmail = await prisma.user.findUnique({ where: { email } });
      if (existingEmail && existingEmail.id !== userId) {
        return res.status(HTTP_STATUS.CONFLICT).json(errorResponse('Este email ya está en uso'));
      }
    }

    // Verificar que el nuevo username no esté en uso
    if (username) {
      const existingUsername = await prisma.user.findUnique({ where: { username } });
      if (existingUsername && existingUsername.id !== userId) {
        return res.status(HTTP_STATUS.CONFLICT).json(errorResponse('Este nombre de usuario ya está en uso'));
      }
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: updates,
      select: {
        id: true,
        username: true,
        email: true,
        rating: true,
        gamesPlayed: true,
        gamesWon: true,
        gamesLost: true,
        ratingPeak: true,
        createdAt: true,
      }
    });

    res.json(user);
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Username o email ya existente'));
    }
    logger.error('Error updating profile:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al actualizar perfil'));
  }
};

/**
 * Quién aparece en el ranking: todos los humanos y los bots que ya jugaron al
 * menos una partida (los bots se crean al primer emparejamiento y deben tener sala).
 */
const RANKED_USERS = {
  OR: [
    { isBot: false },
    { isBot: true, OR: [{ gameRoomsAsP1: { some: {} } }, { gameRoomsAsP2: { some: {} } }] },
  ],
};

/**
 * GET /api/users/rankings
 * Returns top players by rating
 */
export const getRankings = async (req: Request, res: Response) => {
  try {
    const limit = Math.min(parseInt(req.query.limit as string) || 10, 100);
    const offset = Math.max(parseInt(req.query.offset as string) || 0, 0);

    // Los rivales automáticos salen en el ranking solo si ya existen y jugaron alguna partida.
    const total = await prisma.user.count({ where: RANKED_USERS });

    // Obtener usuarios con paginación (solo top 50)
    const users = await prisma.user.findMany({
      where: RANKED_USERS,
      orderBy: { rating: 'desc' },
      take: limit,
      skip: offset,
      select: {
        id: true,
        username: true,
        rating: true,
        gamesPlayed: true,
        gamesWon: true,
        gamesLost: true,
        ratingPeak: true,
        dayStreak: true,
        bestDayStreak: true,
        lastPlayedDay: true,
      }
    });

    // Fetch recent matches for streak calculation
    const userIds = users.map(u => u.id);
    const recentMatches = await prisma.matchHistory.findMany({
      where: {
        OR: [
          { player1Id: { in: userIds } },
          { player2Id: { in: userIds } },
        ],
      },
      orderBy: { playedAt: 'desc' },
      take: 200,
    });

    const streakMap = new Map<string, number>();
    for (const uid of userIds) {
      let streak = 0;
      const userMatches = recentMatches.filter(m => m.player1Id === uid || m.player2Id === uid);
      for (const m of userMatches) {
        if (m.winnerId === uid) streak++;
        else break;
      }
      streakMap.set(uid, streak);
    }

    const entries = users.map((user, index) => {
      const gamesDrawn = user.gamesPlayed - user.gamesWon - user.gamesLost;
      const winRate = user.gamesPlayed > 0
        ? Math.round((user.gamesWon / user.gamesPlayed) * 1000) / 10
        : 0;

      return {
        rank: offset + index + 1,
        id: user.id,
        name: user.username,
        rating: user.rating,
        wins: user.gamesWon,
        games: user.gamesPlayed,
        losses: user.gamesLost,
        draws: gamesDrawn,
        winRate,
        peakRating: user.ratingPeak,
        streak: streakMap.get(user.id) ?? 0,
        ...dayStreakInfo(user),
      };
    });

    // Obtener el ranking del usuario autenticado si existe
    let myRank: typeof entries[0] | undefined = undefined;
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const token = authHeader.substring(7);
        const decoded = verifyAccessToken(token);

        if (decoded.userId) {
          const currentUser = await prisma.user.findUnique({
            where: { id: decoded.userId },
            select: {
              id: true,
              username: true,
              rating: true,
              gamesPlayed: true,
              gamesWon: true,
              gamesLost: true,
              ratingPeak: true,
              dayStreak: true,
              bestDayStreak: true,
              lastPlayedDay: true,
            }
          });

          if (currentUser) {
            // Calcular posición del usuario en el ranking total
            const usersAbove = await prisma.user.count({
              where: { rating: { gt: currentUser.rating }, ...RANKED_USERS }
            });

            // Calcular racha del usuario
            const userMatches = await prisma.matchHistory.findMany({
              where: {
                OR: [
                  { player1Id: currentUser.id },
                  { player2Id: currentUser.id },
                ],
              },
              orderBy: { playedAt: 'desc' },
              take: 20,
            });

            let streak = 0;
            for (const m of userMatches) {
              if (m.winnerId === currentUser.id) streak++;
              else break;
            }

            const gamesDrawn = currentUser.gamesPlayed - currentUser.gamesWon - currentUser.gamesLost;
            const winRate = currentUser.gamesPlayed > 0
              ? Math.round((currentUser.gamesWon / currentUser.gamesPlayed) * 1000) / 10
              : 0;

            myRank = {
              rank: usersAbove + 1,
              id: currentUser.id,
              name: currentUser.username,
              rating: currentUser.rating,
              wins: currentUser.gamesWon,
              games: currentUser.gamesPlayed,
              losses: currentUser.gamesLost,
              draws: gamesDrawn,
              winRate,
              peakRating: currentUser.ratingPeak,
              streak,
              ...dayStreakInfo(currentUser),
            };
          }
        }
      } catch (err) {
        // Token inválido, continuar sin myRank
        logger.error('Error al obtener usuario autenticado para rankings:', err);
      }
    }

    res.json({ entries, total, myRank });
  } catch (error: any) {
    logger.error('Error getting rankings:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al obtener rankings'));
  }
};

/**
 * GET /api/users/:id
 * Returns public profile of a user
 */
export const getPublicProfile = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    const user = await prisma.user.findUnique({
      where: { id },
      select: {
        id: true,
        username: true,
        rating: true,
        gamesPlayed: true,
        gamesWon: true,
        gamesLost: true,
        ratingPeak: true,
        createdAt: true,
      }
    });

    if (!user) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Usuario no encontrado'));
    }

    const gamesDrawn = user.gamesPlayed - user.gamesWon - user.gamesLost;
    const winRate = user.gamesPlayed > 0
      ? Math.round((user.gamesWon / user.gamesPlayed) * 100)
      : 0;

    res.json({
      ...user,
      gamesDrawn,
      winRate,
    });
  } catch (error: any) {
    logger.error('Error getting public profile:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al obtener perfil público'));
  }
};

/**
 * GET /api/users/me/history
 * Returns match history for authenticated user
 */
export const getMatchHistory = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);

    const matches = await prisma.matchHistory.findMany({
      where: {
        OR: [
          { player1Id: userId },
          { player2Id: userId },
        ]
      },
      orderBy: { playedAt: 'desc' },
      take: limit,
    });

    // Get opponent user IDs for fetching names
    const opponentIds = [...new Set(
      matches
        .map(m => m.player1Id === userId ? m.player2Id : m.player1Id)
        .filter((id): id is string => id !== null)
    )];

    // Fetch opponent names
    const opponentNames = new Map<string, string>();
    if (opponentIds.length > 0) {
      const opponents = await prisma.user.findMany({
        where: { id: { in: opponentIds } },
        select: { id: true, username: true },
      });
      for (const u of opponents) {
        opponentNames.set(u.id, u.username);
      }
    }

    // Motivo de fin guardado en la sala, y partidas empezadas que se cerraron por inactividad
    const rooms = await prisma.gameRoom.findMany({
      where: { id: { in: matches.map(m => m.roomId).filter((id): id is string => !!id) } },
      select: { id: true, endReason: true, status: true, matchType: true },
    });
    const roomInfo = new Map(rooms.map(r => [r.id, r]));
    const abandoned = await prisma.gameRoom.findMany({
      where: {
        status: 'ABANDONED',
        startedAt: { not: null },
        OR: [{ player1UserId: userId }, { player2UserId: userId }],
      },
      orderBy: { finishedAt: 'desc' },
      take: limit,
      include: { _count: { select: { moves: true } } },
    });

    const history = matches.map(match => {
      const isPlayer1 = match.player1Id === userId;
      const result = isPlayer1
        ? (match.winnerId === userId ? 'win' : match.winnerId ? 'loss' : 'draw')
        : (match.winnerId === userId ? 'win' : match.winnerId ? 'loss' : 'draw');

      const opponentId = isPlayer1 ? match.player2Id : match.player1Id;
      const opponent = opponentId ? (opponentNames.get(opponentId) || 'IA / Anónimo') : 'IA / Anónimo';

      return {
        // El análisis se busca por la sala: antes se devolvía el id del registro de
        // historial y «Ver análisis» siempre acababa en «Partida no encontrada».
        id: match.roomId,
        matchId: match.id,
        date: match.playedAt.toISOString(),
        opponent,
        result,
        ratingChange: isPlayer1 ? match.ratingChange1 : match.ratingChange2,
        movesCount: match.movesCount,
        duration: match.duration,
        status: roomInfo.get(match.roomId as string)?.status ?? 'FINISHED',
        endReason: roomInfo.get(match.roomId as string)?.endReason ?? null,
        matchType: roomInfo.get(match.roomId as string)?.matchType ?? null,
      };
    });

    for (const room of abandoned) {
      const isPlayer1 = room.player1UserId === userId;
      history.push({
        id: room.id,
        matchId: room.id,
        date: (room.finishedAt ?? room.updatedAt).toISOString(),
        opponent: (isPlayer1 ? room.player2Name : room.player1Name) || 'IA / Anónimo',
        result: 'draw',
        ratingChange: null as any,
        movesCount: room._count.moves,
        duration: room.startedAt && room.finishedAt ? Math.floor((room.finishedAt.getTime() - room.startedAt.getTime()) / 1000) : 0,
        status: 'ABANDONED',
        endReason: room.endReason ?? 'INACTIVITY',
        matchType: room.matchType,
      });
    }
    history.sort((a, b) => b.date.localeCompare(a.date));

    res.json(history.slice(0, limit));
  } catch (error: any) {
    logger.error('Error getting match history:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al obtener historial'));
  }
};

/**
 * GET /api/games/:id/analysis
 * Returns detailed analysis of a completed game
 */
export const getGameAnalysis = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!id) {
      return res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('ID de partida requerido'));
    }

    // Get match history record
    const matchRecord = await prisma.matchHistory.findFirst({
      where: { roomId: id },
    });

    // Get all moves for the game
    const moves = await prisma.move.findMany({
      where: { roomId: id },
      orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }],
    });

    // Partidas que terminaron antes de que el servidor las cerrara al acabar
    // (quedaban «en curso» sin ganador): se cierran ahora con su estado final.
    const pending = await prisma.gameRoom.findUnique({ where: { id }, select: { status: true, boardState: true } });
    if (pending?.status === 'PLAYING') {
      await finishIfOver(id, pending.boardState);
    }

    // Get game room for metadata
    const room = await prisma.gameRoom.findUnique({
      where: { id },
      select: {
        id: true,
        player1Name: true,
        player2Name: true,
        player1UserId: true,
        player2UserId: true,
        player1Id: true,
        player2Id: true,
        player1Color: true,
        winnerId: true,
        status: true,
        startedAt: true,
        finishedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    // Una partida sin jugadas (rendición inmediata) también tiene análisis:
    // resultado, duración y rating.
    if (!room) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Partida no encontrada'));
    }

    // Analyze move quality
    const qualityCounts: Record<string, number> = { BOOK: 0, GOOD: 0, REGULAR: 0, MISTAKE: 0 };
    const captures: any[] = [];
    const checks: any[] = [];
    const totalMoves = moves.length;

    moves.forEach((move) => {
      // Partidas antiguas guardaban la calidad en minúsculas y no se contaba.
      const raw = String(move.quality || 'REGULAR').toUpperCase();
      const quality = raw in qualityCounts ? raw : 'REGULAR';
      qualityCounts[quality] += 1;

      if (move.captured) {
        captures.push({
          moveNumber: move.moveNumber,
          piece: move.pieceType,
          from: move.from,
          to: move.to,
          captured: move.captured,
          playerColor: move.playerColor,
        });
      }
    });

    // Calculate duration
    const startedAt = room.startedAt || room.createdAt;
    const finishedAt = room.finishedAt || room.updatedAt;
    const durationSec = Math.round((finishedAt.getTime() - startedAt.getTime()) / 1000);

    // Quién empezó con cada ejército (el creador puede elegir negras) y quién ganó.
    const p1StartsWhite = String(room.player1Color || 'WHITE').toUpperCase() !== 'BLACK';
    const p1Name = room.player1Name;
    const p2Name = room.player2Name || 'Sin rival';
    const winnerSeat: 1 | 2 | null = !room.winnerId
      ? null
      : (room.winnerId === room.player1UserId || room.winnerId === room.player1Id || room.winnerId === room.player1Name ? 1 : 2);
    const winnerName = winnerSeat === 1 ? p1Name : winnerSeat === 2 ? p2Name : null;
    // Color con el que EMPEZÓ el ganador (los Reverse lo cambian durante la partida).
    const resultColor: 'white' | 'black' | 'draw' = winnerSeat === null
      ? 'draw'
      : ((winnerSeat === 1) === p1StartsWhite ? 'white' : 'black');

    // Build analysis
    const analysis = {
      gameId: room.id,
      players: {
        white: p1StartsWhite ? p1Name : p2Name,
        black: p1StartsWhite ? p2Name : p1Name,
      },
      result: resultColor,
      winnerName,
      finished: room.status === 'FINISHED',
      duration: durationSec,
      totalMoves,
      qualityBreakdown: {
        book: qualityCounts.BOOK,
        good: qualityCounts.GOOD,
        regular: qualityCounts.REGULAR,
        mistake: qualityCounts.MISTAKE,
        bookPercent: totalMoves > 0 ? Math.round((qualityCounts.BOOK / totalMoves) * 100) : 0,
        goodPercent: totalMoves > 0 ? Math.round((qualityCounts.GOOD / totalMoves) * 100) : 0,
        regularPercent: totalMoves > 0 ? Math.round((qualityCounts.REGULAR / totalMoves) * 100) : 0,
        mistakePercent: totalMoves > 0 ? Math.round((qualityCounts.MISTAKE / totalMoves) * 100) : 0,
      },
      keyMoments: {
        captures,
        checks,
      },
      moves: moves.map(m => ({
        id: m.id,
        moveNumber: m.moveNumber,
        playerColor: m.playerColor,
        pieceType: m.pieceType,
        from: m.from,
        to: m.to,
        captured: m.captured,
        quality: String(m.quality || 'REGULAR').toUpperCase(),
        cardPlayed: (() => {
          if (!m.cardPlayed) return null;
          try { return JSON.parse(m.cardPlayed); } catch { return null; }
        })(),
        timestamp: m.timestamp.toISOString(),
      })),
      ratingChange: matchRecord
        ? {
            player1: matchRecord.ratingChange1,
            player2: matchRecord.ratingChange2,
            player1Rating: matchRecord.player1Rating,
            player2Rating: matchRecord.player2Rating,
            // Nombre de cada uno: el jugador 1 no siempre es el de blancas.
            player1Name: p1Name,
            player2Name: p2Name,
            rated: matchRecord.ratingChange1 !== 0 || (matchRecord.ratingChange2 ?? 0) !== 0,
          }
        : null,
    };

    res.json(analysis);
  } catch (error: any) {
    logger.error('Error getting game analysis:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al obtener análisis de la partida'));
  }
};

/**
 * GET /api/users/online
 * Returns list of online users
 */
export const getOnlineUsers = async (_req: Request, res: Response) => {
  try {
    const onlineUserIds = Array.from(connectedUsers.keys());

    if (onlineUserIds.length === 0) {
      return res.json({ users: [] });
    }

    const users = await prisma.user.findMany({
      where: { id: { in: onlineUserIds } },
      select: {
        id: true,
        username: true,
        rating: true,
      },
    });

    const usersWithStatus = users.map(u => ({
      ...u,
      online: true,
    }));

    res.json({ users: usersWithStatus });
  } catch (error: any) {
    logger.error('Error getting online users:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al obtener usuarios en línea'));
  }
};
