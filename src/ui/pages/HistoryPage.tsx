import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { soundManager } from '../../services/soundManager';
import userService, { MatchRecord } from '../../services/userService';
import { Check, X, Scroll } from '@phosphor-icons/react';
import BackButton from '../components/BackButton';

interface GameRecord {
  id: string;
  date: string;
  opponent: string;
  color: 'white' | 'black';
  result: 'win' | 'loss' | 'draw';
  moves: number;
  method: string;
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
  const { t } = useTranslation();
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
        opponent: record.opponent || 'IA / Anónimo',
        color: record.matchColor || 'white',
        result: record.result,
        moves: record.movesCount,
        method: record.ratingChange != null
          ? (record.ratingChange > 0 ? `Rating +${record.ratingChange}` : `Rating ${record.ratingChange}`)
          : 'Partida casual',
      }));

      setHistory(mapped);
    } catch (err: any) {
      console.error('Error loading history:', err);
      setError('No se pudo cargar el historial desde el servidor.');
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
      return new Date(dateStr).toLocaleDateString('es-ES', {
        day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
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

        <div className="history-header">
          <h1 className="history-title"><Scroll size={24} weight="fill" /> {t('history:title')}</h1>
          <p className="history-subtitle">{t('history:subtitle')}</p>
        </div>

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
              <div key={game.id} className="history-card">
                <div className="history-card-header">
                  <span className="history-date">{formatDate(game.date)}</span>
                  <ResultBadge result={game.result} />
                </div>
                <div className="history-card-body">
                  <div className="history-detail">
                    <span className="history-detail-label">{t('history:rival')}</span>
                    <span className="history-detail-value">{game.opponent}</span>
                  </div>
                  <div className="history-detail">
                    <span className="history-detail-label">{t('history:color')}</span>
                    <span className={`history-color-dot ${game.color}-bar`}></span>
                    <span className="history-detail-value">{game.color === 'white' ? t('history:white') : t('history:black')}</span>
                  </div>
                  <div className="history-detail">
                    <span className="history-detail-label">{t('history:moves')}</span>
                    <span className="history-detail-value">{game.moves}</span>
                  </div>
                  <div className="history-detail">
                    <span className="history-detail-label">{t('history:method')}</span>
                    <span className="history-detail-value">{game.method}</span>
                  </div>
                  <button
                    className="btn-analysis-link"
                    onClick={() => navigate(`/analysis/${game.id}`)}
                  >
                    {t('history:viewAnalysis')}
                  </button>
                </div>
              </div>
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
