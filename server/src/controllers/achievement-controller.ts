import { Request, Response } from 'express';
import { HTTP_STATUS, errorResponse } from '../utils/http-status.js';
import { prisma, getIO, connectedUsers } from '../index.js';
import { createNotification } from './notification-controller.js';
import logger from '../utils/logger.js';

// Definiciones hardcodeadas de logros
const ACHIEVEMENT_DEFS = [
  { key: 'first_game', name: 'Primera partida', description: 'Juega tu primera partida', icon: '🎮', category: 'combat', threshold: 1 },
  { key: 'first_win', name: 'Primera victoria', description: 'Gana tu primera partida', icon: '🏆', category: 'combat', threshold: 1 },
  { key: 'five_wins', name: 'Racha ganadora', description: 'Gana 5 partidas', icon: '🔥', category: 'streak', threshold: 5 },
  { key: 'ten_wins', name: 'Veterano', description: 'Gana 10 partidas', icon: '⭐', category: 'combat', threshold: 10 },
  { key: 'twenty_five_wins', name: 'Campeón', description: 'Gana 25 partidas', icon: '👑', category: 'combat', threshold: 25 },
  { key: 'fifty_games', name: 'Jugador dedicado', description: 'Juega 50 partidas', icon: '💪', category: 'special', threshold: 50 },
  { key: 'hundred_games', name: 'Leyenda', description: 'Juega 100 partidas', icon: '🌟', category: 'special', threshold: 100 },
  { key: 'rating_1300', name: 'Subiendo', description: 'Alcanza 1300 de rating', icon: '📈', category: 'rating', threshold: 1300 },
  { key: 'rating_1500', name: 'Competidor', description: 'Alcanza 1500 de rating', icon: '🎯', category: 'rating', threshold: 1500 },
  { key: 'rating_1800', name: 'Maestro', description: 'Alcanza 1800 de rating', icon: '🧠', category: 'rating', threshold: 1800 },
  { key: 'king_hunter', name: 'Cazador de reyes', description: 'Captura 10 reyes', icon: '♚', category: 'combat', threshold: 10 },
  { key: 'perfect_game', name: 'Partida perfecta', description: 'Gana una partida sin cometer errores', icon: '💎', category: 'special', threshold: 1 },
  { key: 'first_friend', name: 'Socializador', description: 'Agrega a tu primer amigo', icon: '🤝', category: 'special', threshold: 1 },
  { key: 'five_friends', name: 'Popular', description: 'Ten 5 amigos', icon: '👥', category: 'special', threshold: 5 },
  // Constancia: días seguidos con al menos una partida online (cuenta la mejor racha)
  { key: 'daily_3', name: 'Constante', description: 'Juega online 3 días seguidos', icon: 'calendar', category: 'daily', threshold: 3 },
  { key: 'daily_7', name: 'Semana completa', description: 'Juega online 7 días seguidos', icon: 'calendar', category: 'daily', threshold: 7 },
  { key: 'daily_14', name: 'Dos semanas', description: 'Juega online 14 días seguidos', icon: 'calendar', category: 'daily', threshold: 14 },
  { key: 'daily_30', name: 'Un mes sin parar', description: 'Juega online 30 días seguidos', icon: 'calendar', category: 'daily', threshold: 30 },
  { key: 'daily_100', name: 'Imparable', description: 'Juega online 100 días seguidos', icon: 'calendar', category: 'daily', threshold: 100 },
];

/**
 * Seed achievement definitions en la DB
 */
export const seedAchievements = async (): Promise<void> => {
  for (const def of ACHIEVEMENT_DEFS) {
    await prisma.achievementDef.upsert({
      where: { key: def.key },
      update: {},
      create: def,
    });
  }
};

/**
 * GET /api/users/me/achievements
 * Returns all achievements for the authenticated user
 */
export const getMyAchievements = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    // Ensure seed exists
    await seedAchievements();

    // Get all achievement definitions
    const defs = await prisma.achievementDef.findMany({
      orderBy: [{ category: 'asc' }, { threshold: 'asc' }],
    });

    // Get user's progress
    const userAchievements = await prisma.userAchievement.findMany({
      where: { userId },
    });

    const userMap = new Map(userAchievements.map(ua => [ua.achievementId, ua]));

    // Get user stats for progress calculation
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        gamesPlayed: true,
        gamesWon: true,
        rating: true,
        ratingPeak: true,
        bestDayStreak: true,
      },
    });

    // Count king captures
    const kingCaptures = await prisma.move.count({
      where: {
        userId,
        captured: 'king',
      },
    });

    // Count perfect games (games won with 0 MISTAKE moves)
    // Primero obtener las rooms DONDE el usuario SÍ tuvo errores
    const roomsWithMistakes = (await prisma.move.findMany({
      where: { userId, quality: 'MISTAKE' },
      select: { roomId: true },
      distinct: ['roomId'],
    })).map(m => m.roomId);

    // Luego contar partidas ganadas EXCLUYENDO esas rooms
    const perfectGames = await prisma.matchHistory.count({
      where: {
        winnerId: userId,
        roomId: { notIn: roomsWithMistakes },
      },
    });

    // Count friends
    const friendCount = await prisma.friendship.count({
      where: {
        OR: [
          { requesterId: userId, status: 'ACCEPTED' },
          { receiverId: userId, status: 'ACCEPTED' },
        ],
      },
    });

    const achievements = defs.map(def => {
      const ua = userMap.get(def.id);
      let progress = ua?.progress ?? 0;

      // Calculate progress based on achievement type
      switch (def.key) {
        case 'first_game':
        case 'fifty_games':
        case 'hundred_games':
          progress = user?.gamesPlayed ?? 0;
          break;
        case 'first_win':
        case 'five_wins':
        case 'ten_wins':
        case 'twenty_five_wins':
          progress = user?.gamesWon ?? 0;
          break;
        case 'rating_1300':
        case 'rating_1500':
        case 'rating_1800':
          progress = user?.ratingPeak && user.ratingPeak > 0 ? user.ratingPeak : (user?.rating ?? 0);
          break;
        case 'king_hunter':
          progress = kingCaptures;
          break;
        case 'perfect_game':
          progress = perfectGames;
          break;
        case 'first_friend':
        case 'five_friends':
          progress = friendCount;
          break;
        case 'daily_3':
        case 'daily_7':
        case 'daily_14':
        case 'daily_30':
        case 'daily_100':
          progress = user?.bestDayStreak ?? 0;
          break;
      }

      const isUnlocked = progress >= def.threshold;

      return {
        id: def.id,
        key: def.key,
        name: def.name,
        description: def.description,
        icon: def.icon,
        category: def.category,
        threshold: def.threshold,
        progress,
        unlocked: isUnlocked || ua?.unlocked === true,
        unlockedAt: ua?.unlockedAt ?? (isUnlocked ? new Date() : null),
      };
    });

    // Unlock newly achieved ones
    const toUnlock = achievements.filter(a => a.unlocked && !userMap.has(a.id));
    for (const a of toUnlock) {
      await prisma.userAchievement.upsert({
        where: { userId_achievementId: { userId, achievementId: a.id } },
        update: { unlocked: true, unlockedAt: new Date(), progress: a.progress },
        create: { userId, achievementId: a.id, unlocked: true, unlockedAt: new Date(), progress: a.progress },
      });
    }

    // Update progress for existing
    for (const a of achievements) {
      const existing = userMap.get(a.id);
      if (existing && existing.progress !== a.progress) {
        await prisma.userAchievement.update({
          where: { id: existing.id },
          data: { progress: a.progress },
        });
      }
    }

    const unlockedCount = achievements.filter(a => a.unlocked).length;

    res.json({
      achievements,
      unlockedCount,
      totalCount: achievements.length,
    });
  } catch (error: any) {
    logger.error('Error getting achievements:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al obtener logros'));
  }
};

/**
 * POST /api/users/me/achievements/check
 * Check and unlock achievements after a game finishes
 */
export const checkAchievements = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    await seedAchievements();

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { gamesPlayed: true, gamesWon: true, ratingPeak: true, rating: true, bestDayStreak: true },
    });

    if (!user) {
      return res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Usuario no encontrado'));
    }

    // Get current progress
    const kingCaptures = await prisma.move.count({
      where: { userId, captured: 'king' },
    });

    const friendCount = await prisma.friendship.count({
      where: {
        OR: [
          { requesterId: userId, status: 'ACCEPTED' },
          { receiverId: userId, status: 'ACCEPTED' },
        ],
      },
    });

    const defs = await prisma.achievementDef.findMany();
    const userAchievements = await prisma.userAchievement.findMany({
      where: { userId },
    });
    const userMap = new Map(userAchievements.map(ua => [ua.achievementId, ua]));

    const newlyUnlocked: any[] = [];

    for (const def of defs) {
      if (userMap.has(def.id)) continue; // Already tracked

      let progress = 0;
      switch (def.key) {
        case 'first_game':
        case 'fifty_games':
        case 'hundred_games':
          progress = user.gamesPlayed;
          break;
        case 'first_win':
        case 'five_wins':
        case 'ten_wins':
        case 'twenty_five_wins':
          progress = user.gamesWon;
          break;
        case 'rating_1300':
        case 'rating_1500':
        case 'rating_1800':
          progress = user.ratingPeak;
          break;
        case 'king_hunter':
          progress = kingCaptures;
          break;
        case 'first_friend':
        case 'five_friends':
          progress = friendCount;
          break;
        case 'daily_3':
        case 'daily_7':
        case 'daily_14':
        case 'daily_30':
        case 'daily_100':
          progress = user.bestDayStreak;
          break;
      }

      if (progress >= def.threshold) {
        await prisma.userAchievement.create({
          data: {
            userId,
            achievementId: def.id,
            progress,
            unlocked: true,
            unlockedAt: new Date(),
          },
        });
        newlyUnlocked.push({ key: def.key, name: def.name, icon: def.icon });

        // Crear notificación de logro desbloqueado
        await createNotification(
          userId,
          'achievement',
          `¡Logro desbloqueado: ${def.name}!`,
          '/achievements'
        );
      }
    }

    res.json({ newlyUnlocked });
  } catch (error: any) {
    logger.error('Error checking achievements:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al verificar logros'));
  }
};
