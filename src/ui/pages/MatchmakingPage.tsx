/**
 * MatchmakingPage - Online multiplayer matchmaking (automático)
 * Comienza a buscar automáticamente al entrar y redirige cuando encuentra oponente
 */

import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { socketService } from '../../services/socketService';
import {
  joinMatchmakingWS,
  leaveMatchmakingWS,
  onMatchFound,
  onQueued,
  onLeft,
  onMMError,
  offMatchmaking,
  type MatchFoundData,
} from '../../services/matchmakingService';
import { GlobeSimple, Warning, Star, X } from '@phosphor-icons/react';
import BackButton from '../components/BackButton';

export const MatchmakingPage: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [searching, setSearching] = useState(false);
  const [queueTime, setQueueTime] = useState(0);
  const [queuePosition, setQueuePosition] = useState(0);
  const [error, setError] = useState('');

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Iniciar búsqueda automáticamente al cargar
  useEffect(() => {
    if (!user || searching) return;

    startSearch();
  }, [user]);

  const startSearch = () => {
    if (!user) return;
    setError('');
    setSearching(true);
    setQueueTime(0);
    setQueuePosition(0);

    timerRef.current = setInterval(() => {
      setQueueTime(prev => prev + 1);
    }, 1000);

    socketService.connect(localStorage.getItem('accessToken') || undefined);
    socketService.on('connected', () => {
      joinMatchmakingWS(user.id, user.username, user.rating);
    });

    if (socketService.isConnected()) {
      joinMatchmakingWS(user.id, user.username, user.rating);
    }
  };

  // Cancelar búsqueda y volver al dashboard
  const handleCancelSearch = () => {
    if (!user) return;
    stopTimer();
    leaveMatchmakingWS(user.id);
    navigate('/dashboard');
  };

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const formatTime = (seconds: number): string => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  // Listeners de WebSocket
  useEffect(() => {
    onQueued((data) => {
      setQueuePosition(data.position);
    });

    onMatchFound((data: MatchFoundData) => {
      stopTimer();
      setSearching(false);
      // Redirigir automáticamente a la sala de espera
      navigate(`/rooms/${data.roomCode}/waiting`);
    });

    onLeft(() => {
      setSearching(false);
      setQueueTime(0);
      setQueuePosition(0);
    });

    onMMError((data) => {
      setError(data.error);
      setSearching(false);
      stopTimer();
    });

    return () => {
      offMatchmaking();
      stopTimer();
    };
  }, []);

  // Limpiar cola al desmontar
  useEffect(() => {
    return () => {
      if (user && searching) {
        leaveMatchmakingWS(user.id);
      }
    };
  }, [user, searching]);

  return (
    <div className="play-ai-page">
      <div className="play-ai-container">
        {/* Back button */}
        <BackButton to="/dashboard" />

        {/* Header */}
        <div className="play-ai-header">
          <span className="play-ai-icon"><GlobeSimple size={48} weight="fill" /></span>
          <h1>{t('matchmaking:title')}</h1>
          <p className="play-ai-subtitle">
            {t('matchmaking:subtitle')}
          </p>
        </div>

        {/* Error */}
        {error && (
          <div className="mm-error-simple" role="alert">
            <Warning size={18} weight="fill" /> {error}
            <button onClick={() => setError('')}>×</button>
          </div>
        )}

        {/* Buscando oponente */}
        <div className="mm-searching">
          <div className="mm-spinner"></div>
          <h2>{t('matchmaking:searching')}</h2>

          {/* Info del jugador */}
          <div className="mm-player-info-simple">
            <div className="mm-player-name">{user?.username}</div>
            <div className="mm-player-rating"><Star size={16} weight="fill" /> {user?.rating ?? 300}</div>
          </div>

          {/* Info de búsqueda */}
          <div className="mm-search-info">
            <div className="mm-info-row">
              <span className="mm-info-label">{t('matchmaking:timeElapsed')}</span>
              <span className="mm-info-value">{formatTime(queueTime)}</span>
            </div>
            {queuePosition > 0 && (
              <div className="mm-info-row">
                <span className="mm-info-label">{t('matchmaking:playersInQueue')}</span>
                <span className="mm-info-value">{queuePosition}</span>
              </div>
            )}
            {queueTime > 15 && (
              <div className="mm-expand-notice">
                {t('matchmaking:expandedRange')}
              </div>
            )}
          </div>

          {/* Botón cancelar */}
          <button className="play-ai-start-btn btn-cancel-simple" onClick={handleCancelSearch}>
            <X size={18} weight="bold" /> {t('matchmaking:cancelSearch')}
          </button>
        </div>
      </div>
    </div>
  );
};
