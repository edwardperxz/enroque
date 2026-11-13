import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CalendarCheck, CaretLeft, CaretRight, Crown, Fire, Play, Trophy } from '@phosphor-icons/react';
import { soundManager } from '../../services/soundManager';
import userService from '../../services/userService';
import type { RankingsPage as RankingsPageData } from '../../services/userService';
import { useAuth } from '../../contexts/AuthContext';
import { PageHeader } from '../components/PageHeader';
import BackButton from '../components/BackButton';

const PAGE_SIZE = 10;
const MAX_RANKINGS = 50;

interface Entry {
  id: string;
  rank: number;
  name: string;
  rating: number;
  wins: number;
  games: number;
  winRate: number;
  peakRating?: number;
  streak: number;
  /** Días seguidos con partida online (0 si se rompió). */
  dayStreak?: number;
  playedToday?: boolean;
}

const TONES = ['red', 'blue', 'green', 'yellow'] as const;
/** Color de carta estable por jugador (para su inicial). */
const toneFor = (name: string) => TONES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];

const Initial: React.FC<{ name: string; size?: 'sm' | 'lg' }> = ({ name, size = 'sm' }) => (
  <span className={`rk-avatar rk-avatar--${size} ip-tone--${toneFor(name)}`} aria-hidden="true">
    {name.charAt(0).toUpperCase()}
  </span>
);

const PODIUM_TONE: Record<number, string> = { 1: 'yellow', 2: 'blue', 3: 'red' };

export const RankingsPage: React.FC = () => {
  const { t } = useTranslation('rankings');
  const auth = useAuth();
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const user = auth?.user ?? null;
  const [rankings, setRankings] = useState<Entry[]>([]);
  const [myRank, setMyRank] = useState<Entry | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const totalPages = Math.min(Math.ceil(total / PAGE_SIZE), Math.ceil(MAX_RANKINGS / PAGE_SIZE));

  const loadRankings = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const data: RankingsPageData = await userService.getRankings(page * PAGE_SIZE, PAGE_SIZE);
      setRankings(Array.isArray(data?.entries) ? (data.entries as Entry[]) : []);
      setTotal(typeof data?.total === 'number' ? data.total : 0);
      setMyRank((data?.myRank as Entry) ?? null);
    } catch (err) {
      console.error('Error loading rankings:', err);
      setError(t('loadError'));
      setRankings([]);
      setTotal(0);
      setMyRank(null);
    } finally {
      setLoading(false);
    }
  }, [page, t]);

  useEffect(() => {
    soundManager.init();
    loadRankings();
  }, [loadRankings]);

  const isMe = (e: Entry) => !!user && (e.id === (user as any).id || e.name === user.username);
  const podium = page === 0 ? rankings.filter((e) => e.rank <= 3) : [];
  const rest = page === 0 ? rankings.filter((e) => e.rank > 3) : rankings;
  const meVisible = rankings.some(isMe);
  // Orden visual del podio: 2.º, 1.º, 3.º
  const podiumOrder = [2, 1, 3].map((r) => podium.find((e) => e.rank === r)).filter(Boolean) as Entry[];

  const Row: React.FC<{ e: Entry; me?: boolean }> = ({ e, me }) => (
    <li className={`rk-row ${me ? 'is-me' : ''}`}>
      <span className="rk-rank">{e.rank}</span>
      <span className="rk-player">
        <Initial name={e.name} />
        <span className="rk-name">{e.name}</span>
        {me && <span className="rk-me-chip">{t('you')}</span>}
      </span>
      <span className="rk-rating">{e.rating}</span>
      <span className="rk-record">
        {e.wins}
        <small>/{e.games}</small>
      </span>
      <span className="rk-winrate">
        <span className="rk-bar" aria-hidden="true">
          <span style={{ width: `${Math.min(100, Math.max(0, e.winRate))}%` }} />
        </span>
        <b>{e.winRate.toFixed(0)}%</b>
      </span>
      <span className={`rk-streak ${e.streak >= 3 ? 'is-hot' : ''}`} title={t('winStreakTitle')}>
        {e.streak > 0 ? (
          <>
            <Fire size={16} weight="fill" aria-hidden="true" /> {e.streak}
          </>
        ) : (
          '—'
        )}
      </span>
      <span className={`rk-days ${e.dayStreak && e.playedToday ? 'is-today' : ''}`} title={t('dayStreakTitle')}>
        {e.dayStreak ? (
          <>
            <CalendarCheck size={16} weight="fill" aria-hidden="true" /> {e.dayStreak}
          </>
        ) : (
          '—'
        )}
      </span>
    </li>
  );

  return (
    <div className="ip-page">
      <div className="ip-container">
        <BackButton />
        <PageHeader icon={Trophy} color="yellow" kicker={t('common:pageKicker.rankings')} title={t('title')} subtitle={t('subtitle')} />

        {error && (
          <div className="auth-error rk-error" role="alert">
            <span>{error}</span>
            <button onClick={loadRankings} className="ip-btn-ghost ip-btn-ghost--sm">
              {t('retry')}
            </button>
          </div>
        )}

        {loading ? (
          <div className="loading-state">{t('loading')}</div>
        ) : rankings.length === 0 && !error ? (
          <div className="empty-state">
            <div className="empty-state-icon">
              <Trophy size={48} weight="fill" />
            </div>
            <h3>{t('empty')}</h3>
            <p>{t('emptyAction')}</p>
          </div>
        ) : (
          <>
            {podiumOrder.length > 0 && (
              <ol className="rk-podium" aria-label={t('podium')}>
                {podiumOrder.map((e) => (
                  <li key={e.id} className={`rk-podium-spot rk-place-${e.rank} ip-tone--${PODIUM_TONE[e.rank]} ${isMe(e) ? 'is-me' : ''}`}>
                    <div className="rk-podium-card">
                      {e.rank === 1 && <Crown className="rk-crown" size={46} weight="fill" aria-hidden="true" />}
                      <Initial name={e.name} size="lg" />
                      <span className="rk-podium-name">{e.name}</span>
                      <span className="rk-podium-rating">
                        {e.rating} <small>{t('rating')}</small>
                      </span>
                      <span className="rk-podium-meta">
                        {t('winsOf', { wins: e.wins, games: e.games })}
                      </span>
                      <span className="rk-podium-streaks">
                        {e.streak > 0 && (
                          <span className="rk-pill rk-pill--fire" title={t('winStreakTitle')}>
                            <Fire size={14} weight="fill" aria-hidden="true" /> {e.streak}
                          </span>
                        )}
                        {!!e.dayStreak && (
                          <span className={`rk-pill rk-pill--days ${e.playedToday ? 'is-today' : ''}`} title={t('dayStreakTitle')}>
                            <CalendarCheck size={14} weight="fill" aria-hidden="true" /> {t('daysOf', { count: e.dayStreak })}
                          </span>
                        )}
                      </span>
                    </div>
                    <div className="rk-step" aria-hidden="true">
                      <span>{e.rank}</span>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {rest.length > 0 && (
              <div className="rk-table">
                <div className="rk-head" aria-hidden="true">
                  <span>#</span>
                  <span>{t('player')}</span>
                  <span>{t('rating')}</span>
                  <span>{t('record')}</span>
                  <span>{t('winRate')}</span>
                  <span title={t('winStreakTitle')}>
                    <Fire size={16} weight="fill" />
                  </span>
                  <span title={t('dayStreakTitle')}>{t('dayStreak')}</span>
                </div>
                <ol className="rk-list">
                  {rest.map((e) => (
                    <Row key={e.id} e={e} me={isMe(e)} />
                  ))}
                </ol>
              </div>
            )}

            {totalPages > 1 && (
              <nav className="rk-pagination" aria-label={t('pagination')}>
                <button disabled={page === 0} onClick={() => setPage((p) => p - 1)} className="rk-page-btn" aria-label={t('prev')}>
                  <CaretLeft size={18} weight="bold" />
                </button>
                {Array.from({ length: totalPages }, (_, i) => (
                  <button
                    key={i}
                    onClick={() => setPage(i)}
                    className={`rk-page-btn ${i === page ? 'is-active' : ''}`}
                    aria-current={i === page ? 'page' : undefined}
                  >
                    {i + 1}
                  </button>
                ))}
                <button disabled={page >= totalPages - 1} onClick={() => setPage((p) => p + 1)} className="rk-page-btn" aria-label={t('next')}>
                  <CaretRight size={18} weight="bold" />
                </button>
              </nav>
            )}

            {isAuthenticated && myRank && !meVisible && (
              <div className="rk-mine">
                <span className="ip-eyebrow">{t('yourRank')}</span>
                <ol className="rk-list">
                  <Row e={{ ...myRank, name: user?.username || myRank.name }} me />
                </ol>
              </div>
            )}
          </>
        )}

        <section className="ip-cta ip-cta--slim">
          <div className="ip-cta-text">
            <h2>{t('ctaTitle')}</h2>
            <p>{t('ctaText')}</p>
          </div>
          <div className="ip-cta-actions">
            <Link
              to={isAuthenticated ? '/dashboard' : '/register'}
              className="btn-primary ip-btn"
              onClick={() => soundManager.play('button-click')}
            >
              <Play size={18} weight="fill" /> {t('cta')}
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
};
