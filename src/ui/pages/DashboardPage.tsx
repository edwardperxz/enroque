import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { soundManager } from '../../services/soundManager';
import { GameController, LinkSimple, GlobeSimple, Robot, User, Trophy, Scroll, Users, BookOpen, Gear } from '@phosphor-icons/react';

interface RecentGame {
  id: string;
  opponent: string;
  color: string;
  result: string;
  date: string;
}

export const DashboardPage: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const [joinCode, setJoinCode] = useState('');
  const [error, setError] = useState('');
  const [recentGames, setRecentGames] = useState<RecentGame[]>([]);

  // Initialize sound manager and load recent games
  useEffect(() => {
    soundManager.init();
    try {
      const stored = localStorage.getItem('enroque-history');
      if (stored) {
        const games = JSON.parse(stored);
        setRecentGames(games.slice(0, 5));
      }
    } catch { /* ignore */ }
  }, []);

  const handleCreateRoom = () => {
    navigate('/rooms/create');
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!joinCode.trim()) {
      setError(t('dashboard:error.enterCode'));
      return;
    }

    navigate(`/rooms/${joinCode.trim().toUpperCase()}/waiting`);
  };

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString('es-ES', {
        day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
      });
    } catch {
      return dateStr;
    }
  };

  const getResultLabel = (result: string) => {
    switch (result) {
      case 'win': return { label: t('common:results.win'), cls: 'result-win' };
      case 'loss': return { label: t('common:results.loss'), cls: 'result-loss' };
      case 'draw': return { label: t('common:results.draw'), cls: 'result-draw' };
      default: return { label: result, cls: 'result-draw' };
    }
  };

  return (
    <div className="dashboard-page">
      <div className="dashboard-header">
        <div className="dashboard-brand">
          <img src="/logo-principal.svg" alt="ENROQUE" className="dashboard-logo-img" />
        </div>
        <h1>{t('dashboard:greeting', { username: user?.username })}</h1>
        <div className="user-stats-mini">
          <div className="stat-badge">
            <span className="stat-label">{t('dashboard:rating')}</span>
            <span className="stat-value">{user?.rating ?? 300}</span>
          </div>
          <div className="stat-badge">
            <span className="stat-label">{t('dashboard:gamesPlayed')}</span>
            <span className="stat-value">{user?.gamesPlayed || 0}</span>
          </div>
          <div className="stat-badge">
            <span className="stat-label">{t('dashboard:wins')}</span>
            <span className="stat-value">{user?.gamesWon || 0}</span>
          </div>
        </div>
      </div>

      {error && (
        <div className="dashboard-error" role="alert">
          <span>{error}</span>
          <button onClick={() => setError('')} className="error-close">×</button>
        </div>
      )}

      <div className="dashboard-grid">
        {/* Matchmaking Online */}
        <div className="dashboard-card">
          <div className="card-icon">
            <GlobeSimple size={48} weight="fill" />
          </div>
          <h2>{t('dashboard:findOnlineGame')}</h2>
          <p>{t('dashboard:findOnlineGameDesc')}</p>
          <button
            onClick={() => navigate('/matchmaking')}
            className="btn-green btn-full"
          >
            {t('dashboard:findOpponent')}
          </button>
          <small className="card-hint">{t('dashboard:matchmakingHint')}</small>
        </div>

        {/* Crear Sala */}
        <div className="dashboard-card">
          <div className="card-icon">
            <GameController size={48} weight="fill" />
          </div>
          <h2>{t('dashboard:createPrivateGame')}</h2>
          <p>{t('dashboard:createPrivateGameDesc')}</p>
          <button
            onClick={handleCreateRoom}
            className="btn-red btn-full"
          >
            {t('dashboard:createRoom')}
          </button>
        </div>

        {/* Unirse a Sala */}
        <div className="dashboard-card">
          <div className="card-icon">
            <LinkSimple size={48} weight="fill" />
          </div>
          <h2>{t('dashboard:joinGame')}</h2>
          <p>{t('dashboard:joinGameDesc')}</p>
          <form onSubmit={handleJoinRoom} className="join-form">
            <input
              type="text"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder={t('dashboard:joinCodePlaceholder')}
              maxLength={3}
              className="code-input"
            />
            <button
              type="submit"
              className="btn-blue btn-full"
              disabled={joinCode.length !== 3}
            >
              {t('dashboard:join')}
            </button>
          </form>
        </div>

        {/* Jugar vs IA */}
        <div className="dashboard-card">
          <div className="card-icon">
            <Robot size={48} weight="fill" />
          </div>
          <h2>{t('dashboard:playVsAI')}</h2>
          <p>{t('dashboard:playVsAIDesc')}</p>
          <button
            onClick={() => navigate('/play-ai')}
            className="btn-blue btn-full"
          >
            {t('dashboard:playVsAIBtn')}
          </button>
          <small className="card-hint">{t('dashboard:aiHint')}</small>
        </div>
      </div>

      {/* Recent Games */}
      {recentGames.length > 0 && (
        <div className="dashboard-recent">
          <h3>{t('dashboard:recentGames')}</h3>
          <div className="recent-games-list">
            {recentGames.map((game) => {
              const { label, cls } = getResultLabel(game.result);
              return (
                <div key={game.id} className="recent-game-card">
                  <div className="recent-game-info">
                    <span className="recent-game-date">{formatDate(game.date)}</span>
                    <span className={`recent-game-result ${cls}`}>{label}</span>
                  </div>
                  <div className="recent-game-details">
                    <span className="recent-game-opponent">vs {game.opponent}</span>
                    <span className={`recent-game-color ${game.color}`}>
                      {game.color === 'white' ? t('common:colors.white') : t('common:colors.black')}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
          <button onClick={() => navigate('/history')} className="btn-view-all">
            {t('dashboard:viewAllHistory')}
          </button>
        </div>
      )}

      {/* Quick Links */}
      <div className="dashboard-quick-links">
        <h3>{t('dashboard:quickAccess')}</h3>
        <div className="quick-links-grid">
          <button onClick={() => navigate('/profile')} className="quick-link">
            <span className="quick-link-icon-svg"><User size={24} weight="fill" /></span>
            <span className="ql-label">{t('dashboard:myProfile')}</span>
          </button>
          <button onClick={() => navigate('/rankings')} className="quick-link">
            <span className="quick-link-icon-svg"><Trophy size={24} weight="fill" /></span>
            <span className="ql-label">{t('common:navigation.rankings')}</span>
          </button>
          <button onClick={() => navigate('/history')} className="quick-link">
            <span className="quick-link-icon-svg"><Scroll size={24} weight="fill" /></span>
            <span className="ql-label">{t('common:navigation.history')}</span>
          </button>
          <button onClick={() => navigate('/friends')} className="quick-link">
            <span className="quick-link-icon-svg"><Users size={24} weight="fill" /></span>
            <span className="ql-label">{t('common:navigation.friends')}</span>
          </button>
          <button onClick={() => navigate('/rules')} className="quick-link">
            <span className="quick-link-icon-svg"><BookOpen size={24} weight="fill" /></span>
            <span className="ql-label">{t('common:navigation.rules')}</span>
          </button>
          <button onClick={() => navigate('/settings')} className="quick-link">
            <span className="quick-link-icon-svg"><Gear size={24} weight="fill" /></span>
            <span className="ql-label">{t('common:navigation.settings')}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
