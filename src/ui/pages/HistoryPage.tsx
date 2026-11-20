import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { soundManager } from '../../services/soundManager';
import userService, { MatchRecord } from '../../services/userService';
import { Check, X, Scroll } from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import BackButton from '../components/BackButton';

interface GameRecord {
  id: string;
  date: string;
  opponent: string;
  color: 'white' | 'black';
  result: 'win' | 'loss' | 'draw';
  moves: number;
  ratingChange: number | null;
  matchType: string | null;
  abandoned?: boolean;
  endReason?: string | null;
}

const ResultBadge: React.FC<{ result: 'win' | 'loss' | 'draw' }> = ({ result }) => {
  const { t } = useTranslation();
  const map = {
    win: { label: t('history:win'), cls: 'result-win', icon: <Check size={16} weight="bold" /> },
    loss: { label: t('history:loss'), cls: 'result-loss', icon: <X size={16} weight="bold" /> },
    draw: { label: t('history:draw'), cls: 'result-draw', icon: '=' },
  };
  const { label, cls, icon } = map[result];
  return <span className={`history-result ${cls}`} title={label}>{icon} {label}</span>;
};

export const HistoryPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [history, setHistory] = useState<GameRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    soundManager.init();
    loadHistory();
  }, []);

  const loadHistory = async () => {
    try {
      setLoading(true);
      const data = await userService.getMatchHistory(50);

      // Map API records to display format
      const mapped: GameRecord[] = data.map((record: MatchRecord) => ({
        id: record.id,
        date: record.date,
        opponent: record.opponent || t('history:anonymous'),
        color: record.matchColor || 'white',
        result: record.result,
        moves: record.movesCount,
        ratingChange: record.ratingChange ?? null,
        matchType: record.matchType ?? null,
        abandoned: record.status === 'ABANDONED',
        endReason: record.endReason ?? null,
      }));

      setHistory(mapped);
    } catch (err: any) {
      console.error('Error loading history:', err);
      setError(t('history:loadError'));
      // Fallback to localStorage
      try {
        const stored = localStorage.getItem('enroque-history');
        if (stored) setHistory(JSON.parse(stored));
      } catch { /* ignore */ }
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString(i18n.language, {
        day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="history-page">
      <div className="history-container">
        <BackButton to="/dashboard" />

        {error && (
          <div className="dashboard-error" role="alert">
            <span>{error}</span>
            <button onClick={() => setError('')} className="error-close">&times;</button>
          </div>
        )}

        <PageHeader icon={Scroll} color="blue" kicker={t('common:pageKicker.history')} title={t('history:title')} subtitle={t('history:subtitle')} />

        {loading ? (
          <div className="loading-state">{t('history:loading')}</div>
        ) : history.length === 0 ? (
          <div className="history-empty">
            <p className="history-empty-icon"><svg width="48" height="48" viewBox="0 0 48 48" fill="none"><circle cx="24" cy="14" r="8" fill="currentColor" stroke="#1B1830" strokeWidth="3"/><path d="M16 26 C16 22 20 20 24 20 C28 20 32 22 32 26 L34 38 C34 40 32 42 28 42 L20 42 C16 42 14 40 14 38 Z" fill="currentColor" stroke="#1B1830" strokeWidth="3" strokeLinejoin="round"/></svg></p>
            <p className="history-empty-text">{t('history:empty')}</p>
            <p className="history-empty-hint">{t('history:emptyAction')}</p>
          </div>
        ) : (
          <div className="history-list">
            {history.map(game => (
              <button
                key={game.id}
                type="button"
                className="history-card"
                onClick={() => navigate(`/analysis/${game.id}`)}
                title={t('history:viewAnalysis')}
              >
                <div className="history-card-header">
                  {game.abandoned
                    ? <span className="history-result result-draw">{t('history:abandoned')}</span>
                    : <ResultBadge result={game.result} />}
                  <span className={`history-type history-type-${(game.matchType || 'PRIVATE').toLowerCase()}`}>
                    {t(`history:types.${game.matchType || 'PRIVATE'}`, { defaultValue: t('history:types.PRIVATE') })}
                  </span>
                </div>
                <div className="history-card-main">
                  <span className={`history-color-dot ${game.color}-bar`} title={game.color === 'white' ? t('history:white') : t('history:black')}></span>
                  <span className="history-vs">{t('history:vs')}</span>
                  <span className="history-opponent">{game.opponent}</span>
                  {game.ratingChange != null && game.ratingChange !== 0 && (
                    <span className={`history-rating ${game.ratingChange > 0 ? 'up' : 'down'}`}>
                      {game.ratingChange > 0 ? `+${game.ratingChange}` : game.ratingChange}
                    </span>
                  )}
                </div>
                <div className="history-card-meta">
                  <span>{formatDate(game.date)}</span>
                  {game.endReason && <span>{t(`history:endReasons.${game.endReason}`, { defaultValue: game.endReason })}</span>}
                  <span>{t('history:movesCount', { count: game.moves })}</span>
                </div>
              </button>
            ))}
          </div>
        )}

        <button onClick={() => { soundManager.play('button-click'); navigate('/dashboard'); }} className="history-cta-btn">
          {t('history:playAgain')}
        </button>
      </div>
    </div>
  );
};
