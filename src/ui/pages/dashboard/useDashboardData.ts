import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import userService from '../../../services/userService';

export interface RecentGame {
  id: string;
  opponent: string | null;
  color: 'white' | 'black';
  result: 'win' | 'loss' | 'draw';
  date: string;
  ratingChange?: number | null;
}

export interface DashboardStats {
  rating: number;
  peak: number;
  games: number;
  wins: number;
  losses: number;
  draws: number;
  winRate: number;
  streak: number;
  /** Días seguidos jugando online y si ya jugó hoy. */
  dayStreak: number;
  playedToday: boolean;
}

const readLocalHistory = (): RecentGame[] => {
  try {
    const stored = localStorage.getItem('enroque-history');
    if (!stored) return [];
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

/** Racha de victorias consecutivas desde la partida más reciente. */
const computeStreak = (games: RecentGame[]): number => {
  let streak = 0;
  for (const g of games) {
    if (g.result !== 'win') break;
    streak++;
  }
  return streak;
};

export const useDashboardData = () => {
  const { user, refreshUser } = useAuth();
  const [recent, setRecent] = useState<RecentGame[]>([]);
  const [loadingRecent, setLoadingRecent] = useState(true);

  // Al entrar, datos frescos del usuario (rating, partidas, racha de días tras jugar)
  useEffect(() => {
    refreshUser().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await userService.getMatchHistory(10);
        if (cancelled) return;
        setRecent(data.map((r) => ({
          id: r.id,
          opponent: r.opponent,
          color: r.matchColor || 'white',
          result: r.result,
          date: r.date,
          ratingChange: r.ratingChange,
        })));
      } catch {
        if (!cancelled) setRecent(readLocalHistory().slice(0, 10));
      } finally {
        if (!cancelled) setLoadingRecent(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const stats = useMemo<DashboardStats>(() => {
    const games = user?.gamesPlayed ?? 0;
    const wins = user?.gamesWon ?? 0;
    const losses = user?.gamesLost ?? 0;
    const rating = user?.rating ?? 300;
    return {
      rating,
      peak: Math.max(user?.ratingPeak ?? rating, rating),
      games,
      wins,
      losses,
      draws: Math.max(0, games - wins - losses),
      winRate: games > 0 ? Math.round((wins / games) * 100) : 0,
      streak: computeStreak(recent),
      dayStreak: user?.dayStreak ?? 0,
      playedToday: user?.playedToday ?? false,
    };
  }, [user, recent]);

  return { user, stats, recent: recent.slice(0, 5), loadingRecent };
};

/** Saludo según la hora local. */
export const greetingKey = (date = new Date()): string => {
  const h = date.getHours();
  if (h < 12) return 'dashboard:hero.greetingMorning';
  if (h < 20) return 'dashboard:hero.greetingAfternoon';
  return 'dashboard:hero.greetingEvening';
};
