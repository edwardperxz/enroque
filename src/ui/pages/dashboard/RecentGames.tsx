import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from '@phosphor-icons/react';
import type { RecentGame } from './useDashboardData';

interface Props {
  games: RecentGame[];
  loading: boolean;
  variant?: 'list' | 'discard';
}

export const RecentGames: React.FC<Props> = ({ games, loading, variant = 'list' }) => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();

  const formatDate = (d: string) => {
    try {
      return new Date(d).toLocaleDateString(i18n.language, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
    } catch {
      return d;
    }
  };

  return (
    <section className={`dsh-recent dsh-recent--${variant}`}>
      <h2 className="dsh-section-title">{t('dashboard:recent.title')}</h2>
      {loading ? (
        <div className="dsh-recent-skeleton" aria-busy="true">
          {[0, 1, 2].map((i) => <span key={i} />)}
        </div>
      ) : games.length === 0 ? (
        <p className="dsh-recent-empty">{t('dashboard:recent.empty')}</p>
      ) : (
        <ul className="dsh-recent-list">
          {games.map((g, i) => (
            <li key={g.id} className={`dsh-recent-item dsh-result-${g.result}`} style={{ '--i': i } as React.CSSProperties}>
              <span className="dsh-recent-badge">{t(`common:results.${g.result}`)}</span>
              <span className="dsh-recent-opponent">
                {t('dashboard:recent.vs', { opponent: g.opponent || t('dashboard:recent.anonymous') })}
              </span>
              <span className={`dsh-recent-color dsh-piece-${g.color}`} title={t(`common:colors.${g.color}`)} />
              <span className="dsh-recent-date">{formatDate(g.date)}</span>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="dsh-link-btn" onClick={() => navigate('/history')}>
        {t('dashboard:recent.viewAll')} <ArrowRight size={16} weight="bold" />
      </button>
    </section>
  );
};
