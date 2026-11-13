import { prisma } from '../index.js';
import logger from './logger.js';

/**
 * Racha de días: días naturales seguidos con al menos una partida online terminada
 * (contra otra persona; la IA no cuenta). Zona horaria configurable con STREAK_TZ.
 *
 * Se guarda la racha al último día jugado. Sigue viva si ese día es hoy o ayer
 * (hoy aún se puede jugar para alargarla); si es anterior, la racha actual es 0.
 */
export const STREAK_TZ = process.env.STREAK_TZ || 'America/Panama';

export const dayKey = (date: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: STREAK_TZ }).format(date); // YYYY-MM-DD

export const shiftDay = (key: string, delta: number): string => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
};

export interface DayStreakFields {
  dayStreak: number;
  bestDayStreak: number;
  lastPlayedDay: string | null;
}

/** Racha actual (0 si ya se rompió). */
export function currentDayStreak(u: DayStreakFields, now: Date = new Date()): number {
  if (!u.lastPlayedDay) return 0;
  const today = dayKey(now);
  return u.lastPlayedDay === today || u.lastPlayedDay === shiftDay(today, -1) ? u.dayStreak : 0;
}

/** ¿Ya jugó hoy? Si la racha está viva pero no ha jugado hoy, la pierde al acabar el día. */
export const playedToday = (u: DayStreakFields, now: Date = new Date()): boolean => u.lastPlayedDay === dayKey(now);

/** Resumen listo para la API. */
export const dayStreakInfo = (u: DayStreakFields, now: Date = new Date()) => ({
  dayStreak: currentDayStreak(u, now),
  bestDayStreak: u.bestDayStreak,
  playedToday: playedToday(u, now),
});

/** Suma el día de hoy a la racha del jugador (idempotente dentro del mismo día). */
export async function registerOnlineDay(userId: string, when: Date = new Date()): Promise<void> {
  try {
    const today = dayKey(when);
    const u = await prisma.user.findUnique({
      where: { id: userId },
      select: { dayStreak: true, bestDayStreak: true, lastPlayedDay: true },
    });
    if (!u || u.lastPlayedDay === today) return;
    const streak = u.lastPlayedDay === shiftDay(today, -1) ? u.dayStreak + 1 : 1;
    await prisma.user.update({
      where: { id: userId },
      data: { dayStreak: streak, bestDayStreak: Math.max(u.bestDayStreak, streak), lastPlayedDay: today },
    });
  } catch (error) {
    logger.error('Error actualizando la racha de días:', error);
  }
}
