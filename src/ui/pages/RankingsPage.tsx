import React, { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { soundManager } from '../../services/soundManager';
import userService from '../../services/userService';
import type { RankingsPage as RankingsPageData } from '../../services/userService';
import { useAuth } from '../../contexts/AuthContext';
import { Medal, Fire, Trophy, CaretLeft, CaretRight } from '@phosphor-icons/react';
import BackButton from '../components/BackButton';

const PAGE_SIZE = 10;
const MAX_RANKINGS = 50;

const RankBadge: React.FC<{ rank: number }> = ({ rank }) => {
  if (rank === 1) return <Medal size={24} weight="fill" color="#FFD700" />;
  if (rank === 2) return <Medal size={24} weight="fill" color="#C0C0C0" />;
  if (rank === 3) return <Medal size={24} weight="fill" color="#CD7F32" />;
  return <span className="rank-number">{rank}</span>;
};

export const RankingsPage: React.FC = () => {
  const { t } = useTranslation('rankings');
  const navigate = useNavigate();
  const auth = useAuth();
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const user = auth?.user ?? null;
  const [rankings, setRankings] = useState<any[]>([]);
  const [myRank, setMyRank] = useState<any | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const totalPages = Math.min(Math.ceil(total / PAGE_SIZE), Math.ceil(MAX_RANKINGS / PAGE_SIZE));

  const loadRankings = useCallback(async () => {
    try {
      setLoading(true);
      const offset = page * PAGE_SIZE;
      const data: RankingsPageData = await userService.getRankings(offset, PAGE_SIZE);

      // Asegurar que los datos tengan la estructura correcta
      setRankings(Array.isArray(data?.entries) ? data.entries : []);
      setTotal(typeof data?.total === 'number' ? data.total : 0);
      if (data?.myRank) {
        setMyRank(data.myRank);
      } else {
        setMyRank(null);
      }
    } catch (err: any) {
      console.error('Error loading rankings:', err);
      setError('No se pudo cargar el ranking.');
      setRankings([]);
      setTotal(0);
      setMyRank(null);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    soundManager.init();
    loadRankings();
  }, [loadRankings]);

  return (
    <div className="rankings-page">
      <div className="rankings-container">
        <BackButton />

        {error && (
          <div className="dashboard-error" role="alert">
            <span>{error}</span>
            <button onClick={() => setError('')} className="error-close">&times;</button>
          </div>
        )}

        <div className="rankings-header">
          <img src="/wordmark.svg" alt="ENROQUE" className="rankings-wordmark" aria-hidden="true" />
          <h1 className="rankings-title">{t('title')}</h1>
          <p className="rankings-subtitle">{t('subtitle')}</p>
        </div>

        {loading ? (
          <div className="loading-state">{t('loading')}</div>
        ) : (
          <>
            <div className="rankings-table">
              <div className="rankings-header-row">
                <div className="rankings-header-row-inner">
                  <span className="rankings-col-rank">#</span>
                  <span className="rankings-col-name">{t('player')}</span>
                  <span className="rankings-col-stat">{t('rating')}</span>
                  <span className="rankings-col-stat">{t('wins')}</span>
                  <span className="rankings-col-stat">{t('games')}</span>
                  <span className="rankings-col-stat">{t('winRate')}</span>
                  <span className="rankings-col-streak"><Fire size={20} weight="fill" /></span>
                </div>
              </div>

              {rankings.length === 0 ? (
                <div className="empty-state">
                  <div className="empty-state-icon"><Trophy size={48} weight="fill" /></div>
                  <h3>{t('empty')}</h3>
                  <p>{t('emptyAction')}</p>
                </div>
              ) : (
                rankings.map(entry => (
                  <div key={entry.id} className={`rankings-row ${entry.rank <= 3 ? 'top-rank' : ''}`}>
                    <div className="rankings-row-inner">
                      <span className="rankings-col-rank"><RankBadge rank={entry.rank} /></span>
                      <span className="rankings-col-name">{entry.name}</span>
                      <span className="rankings-col-stat">{entry.rating}</span>
                      <span className="rankings-col-stat">{entry.wins}</span>
                      <span className="rankings-col-stat">{entry.games}</span>
                      <span className="rankings-col-stat">{entry.winRate.toFixed(1)}%</span>
                      <span className="rankings-col-streak">{entry.streak > 0 ? entry.streak : '—'}</span>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Paginación */}
            {totalPages > 1 && (
              <div className="rankings-pagination">
                <button
                  disabled={page === 0}
                  onClick={() => setPage(p => p - 1)}
                  className="pagination-btn"
                >
                  <CaretLeft size={20} weight="bold" />
                </button>
                <span className="pagination-info">
                  {page + 1} / {totalPages}
                </span>
                <button
                  disabled={page >= totalPages - 1}
                  onClick={() => setPage(p => p + 1)}
                  className="pagination-btn"
                >
                  <CaretRight size={20} weight="bold" />
                </button>
              </div>
            )}
          </>
        )}

        {/* Jugador logueado - al final */}
        {isAuthenticated && myRank && (
          <div className="rankings-my-rank">
            <span className="my-rank-label">{t('yourRank')}</span>
            <div className={`rankings-row ${myRank.rank <= 3 ? 'top-rank' : ''}`}>
              <div className="rankings-row-inner">
                <span className="rankings-col-rank"><span className="rank-number">{myRank.rank}</span></span>
                <span className="rankings-col-name">{user?.username || myRank.name}</span>
                <span className="rankings-col-stat">{myRank.rating}</span>
                <span className="rankings-col-stat">{myRank.wins}</span>
                <span className="rankings-col-stat">{myRank.games}</span>
                <span className="rankings-col-stat">{myRank.winRate.toFixed(1)}%</span>
                <span className="rankings-col-streak">{myRank.streak > 0 ? myRank.streak : '—'}</span>
              </div>
            </div>
          </div>
        )}

        <button onClick={() => { soundManager.play('button-click'); navigate(isAuthenticated ? '/dashboard' : '/login'); }} className="rankings-cta-btn">
          {t('cta')}
        </button>
      </div>
    </div>
  );
};
