import React from 'react';
import { useTranslation } from 'react-i18next';
import { ChartLineUp, Percent, CalendarCheck } from '@phosphor-icons/react';
import type { DashboardStats } from './useDashboardData';

interface Props {
  stats: DashboardStats;
  variant?: 'strip' | 'deck';
}

export const StatsStrip: React.FC<Props> = ({ stats, variant = 'strip' }) => {
  const { t } = useTranslation();
  // Solo lo esencial: rating, % de victorias y racha de días.
  const items = [
    { key: 'rating', value: stats.rating, icon: ChartLineUp, color: 'yellow' },
    { key: 'winRate', value: `${stats.winRate}%`, icon: Percent, color: 'red' },
    { key: 'dayStreak', value: stats.dayStreak, icon: CalendarCheck, color: 'green' },
  ];
  // Racha de días viva pero sin jugar hoy: se pierde al acabar el día
  const dayStreakAtRisk = stats.dayStreak > 0 && !stats.playedToday;
  return (
    <section className={`dsh-stats dsh-stats--${variant}`} aria-label={t('dashboard:stats.title')}>
      {items.map(({ key, value, icon: Icon, color }, i) => (
        <div
          key={key}
          className={`dsh-stat dsh-c-${color} ${key === 'dayStreak' && dayStreakAtRisk ? 'is-at-risk' : ''} ${key === 'dayStreak' && stats.playedToday && stats.dayStreak > 0 ? 'is-done' : ''}`}
          style={{ '--i': i } as React.CSSProperties}
          title={key === 'dayStreak' ? t(dayStreakAtRisk ? 'dashboard:stats.dayStreakAtRisk' : 'dashboard:stats.dayStreakHint') : undefined}
        >
          <span className="dsh-stat-icon"><Icon size={18} weight="fill" /></span>
          <span className="dsh-stat-value">{value}</span>
          <span className="dsh-stat-label">{t(`dashboard:stats.${key}`)}</span>
        </div>
      ))}
    </section>
  );
};
