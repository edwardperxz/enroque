/**
 * MatchmakingPage — búsqueda online.
 * Primero se elige el modo: Unranked (sin ELO) o Ranked (se desbloquea tras jugar
 * unas cuantas unranked). Mientras busca muestra un radar con tu ficha, el tiempo de
 * búsqueda, la cola y consejos de juego, y al encontrar rival enseña el
 * enfrentamiento antes de entrar a la sala.
 */

import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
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
  getMatchmakingStatus,
  type MatchFoundData,
  type MatchMode,
} from '../../services/matchmakingService';
import { GlobeSimple, Warning, Star, X, Users, Timer, Lightbulb, ArrowClockwise, Lightning, Lock, Trophy, GameController } from '@phosphor-icons/react';
import BackButton from '../components/BackButton';
import { PageHeader } from '../components/PageHeader';
import { soundManager } from '../../services/soundManager';
import './matchmaking.css';

/** Tiempo que se muestra el enfrentamiento antes de entrar a la sala. */
const FOUND_DELAY_MS = 1400;
/** Unranked necesarias para jugar ranked (el servidor manda el valor real). */
const UNRANKED_TO_UNLOCK = 5;

const formatTime = (seconds: number): string => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

export const MatchmakingPage: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [searching, setSearching] = useState(false);
  const [queueTime, setQueueTime] = useState(0);
  const [queuePosition, setQueuePosition] = useState(0);
  const [error, setError] = useState('');
  const [found, setFound] = useState<MatchFoundData | null>(null);
  const [tip, setTip] = useState(0);
  /** Modo elegido (null = pantalla de elección). */
  const [mode, setMode] = useState<MatchMode | null>(null);
  const [progress, setProgress] = useState<{ played: number; required: number } | null>(null);
  const modeRef = useRef<MatchMode>('unranked');

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const connectedHandlerRef = useRef<(() => void) | null>(null);
  const tips = t('matchmaking:tips', { returnObjects: true }) as string[];
  const initial = (user?.username?.[0] ?? '?').toUpperCase();

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const required = progress?.required ?? UNRANKED_TO_UNLOCK;
  const played = Math.min(progress?.played ?? 0, required);
  const rankedLocked = !progress || progress.played < progress.required;

  // Partidas unranked jugadas (para saber si las ranked están desbloqueadas)
  useEffect(() => {
    if (!user) return;
    let alive = true;
    getMatchmakingStatus()
      .then((st) => {
        if (alive) setProgress({ played: st.unrankedPlayed ?? 0, required: st.unrankedRequired ?? UNRANKED_TO_UNLOCK });
      })
      .catch(() => {
        if (alive) setProgress({ played: 0, required: UNRANKED_TO_UNLOCK });
      });
    return () => {
      alive = false;
    };
  }, [user]);

  const startSearch = (chosen: MatchMode = modeRef.current) => {
    if (!user) return;
    modeRef.current = chosen;
    setMode(chosen);
    setError('');
    setSearching(true);
    setQueueTime(0);
    setQueuePosition(0);
    stopTimer();
    timerRef.current = setInterval(() => setQueueTime((prev) => prev + 1), 1000);

    socketService.connect(localStorage.getItem('accessToken') || undefined);
    // Unirse a la cola ya, o en cuanto conecte (un solo listener, que se quita al salir)
    if (connectedHandlerRef.current) socketService.off('connected', connectedHandlerRef.current);
    const join = () => joinMatchmakingWS(chosen);
    if (socketService.isConnected()) {
      join();
    } else {
      const onConnected = () => {
        socketService.off('connected', onConnected);
        connectedHandlerRef.current = null;
        join();
      };
      connectedHandlerRef.current = onConnected;
      socketService.on('connected', onConnected);
    }
  };

  // «Buscar otra» desde el fin de partida: /matchmaking?mode=ranked|unranked empieza ya
  const [searchParams] = useSearchParams();
  const autoStartedRef = useRef(false);
  useEffect(() => {
    const wanted = searchParams.get('mode');
    if (autoStartedRef.current || !user || (wanted !== 'ranked' && wanted !== 'unranked')) return;
    autoStartedRef.current = true;
    startSearch(wanted as MatchMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, searchParams]);

  // Si el socket se reconecta mientras se busca (caída de red, reinicio del
  // servidor), la cola del servidor ya no nos tiene: hay que volver a entrar.
  // Antes la pantalla seguía en «Buscando…» para siempre.
  useEffect(() => {
    if (!searching || !user) return;
    const rejoin = () => joinMatchmakingWS(modeRef.current);
    socketService.on('connected', rejoin);
    return () => socketService.off('connected', rejoin);
  }, [searching, user]);

  // Consejos rotando cada 5 s mientras se busca
  useEffect(() => {
    if (!searching || !Array.isArray(tips) || tips.length < 2) return;
    const id = setInterval(() => setTip((i) => (i + 1) % tips.length), 5000);
    return () => clearInterval(id);
  }, [searching, tips]);

  /** Cancela la búsqueda y vuelve a la elección de modo. */
  const handleCancelSearch = () => {
    if (!user) return;
    stopTimer();
    leaveMatchmakingWS(user.id);
    setSearching(false);
    setQueueTime(0);
    setQueuePosition(0);
    setMode(null);
  };

  // Eventos del servidor
  useEffect(() => {
    let foundTimer: ReturnType<typeof setTimeout> | undefined;
    onQueued((data) => setQueuePosition(data.position));
    onMatchFound((data: MatchFoundData) => {
      stopTimer();
      setSearching(false);
      setFound(data);
      soundManager.play('opponent-joined');
      // Sesión de la partida (la que antes guardaba la sala de espera): con el
      // emparejamiento no hay sala de espera, se entra directo al tablero.
      localStorage.setItem('roomId', data.roomId);
      localStorage.setItem('roomCode', data.roomCode);
      localStorage.setItem('playerColor', data.yourColor);
      // Se muestra el enfrentamiento un instante y luego se entra a la partida
      foundTimer = setTimeout(() => navigate(`/game/${data.roomId}`), FOUND_DELAY_MS);
    });
    onLeft(() => {
      setSearching(false);
      setQueueTime(0);
      setQueuePosition(0);
    });
    onMMError((data) => {
      stopTimer();
      setSearching(false);
      if (data.code === 'RANKED_LOCKED') {
        const req = data.unrankedRequired ?? UNRANKED_TO_UNLOCK;
        const done = data.unrankedPlayed ?? 0;
        setProgress({ played: done, required: req });
        setError(t('matchmaking:mode.lockedError', { count: Math.max(1, req - done) }));
        setMode(null);
        return;
      }
      setError(data.error);
    });
    return () => {
      offMatchmaking();
      if (connectedHandlerRef.current) socketService.off('connected', connectedHandlerRef.current);
      stopTimer();
      if (foundTimer) clearTimeout(foundTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sale de la cola si se abandona la página buscando
  useEffect(() => () => {
    if (user && searching) leaveMatchmakingWS(user.id);
  }, [user, searching]);

  return (
    <div className="play-ai-page mmk-page">
      <div className="mmk-container">
        <BackButton to="/dashboard" />
        {mode && (
          <PageHeader icon={GlobeSimple} color="red" kicker={t('common:pageKicker.matchmaking')} title={t('matchmaking:title')} subtitle={t('matchmaking:subtitle')} />
        )}

        {error && (
          <div className="mmk-error" role="alert">
            <Warning size={22} weight="fill" />
            <span>{error}</span>
            {mode && (
              <button type="button" className="dsh-btn dsh-btn--yellow mmk-retry" onClick={() => startSearch()}>
                <ArrowClockwise size={16} weight="bold" /> {t('matchmaking:retry')}
              </button>
            )}
          </div>
        )}

        <section className={`mmk-stage ${found ? 'is-found' : ''} ${!mode && !found ? 'is-choice' : ''}`} aria-live="polite">
          {found ? (
            /* Enfrentamiento */
            <div className="mmk-versus">
              <h2 className="mmk-title"><Lightning size={26} weight="fill" /> {t('matchmaking:matchFound')}</h2>
              <span className={`mmk-mode-badge is-${found.mode ?? modeRef.current}`}>
                {t(`matchmaking:mode.${found.mode ?? modeRef.current}.label`)}
              </span>
              <div className="mmk-versus-row">
                <div className="mmk-player">
                  <span className="mmk-avatar">{initial}</span>
                  <strong>{user?.username}</strong>
                  <span><Star size={14} weight="fill" /> {user?.rating ?? 300}</span>
                </div>
                <span className="mmk-vs">VS</span>
                <div className="mmk-player mmk-player--rival">
                  <span className="mmk-avatar">{(found.opponentUsername?.[0] ?? '?').toUpperCase()}</span>
                  <strong>{found.opponentUsername}</strong>
                  <span><Star size={14} weight="fill" /> {found.opponentRating}</span>
                </div>
              </div>
              <p className="mmk-entering">{t('matchmaking:entering')}</p>
            </div>
          ) : !mode ? (
            /* Elección de modo: dos opciones, nada más */
            <div className="mmk-modes">
              <h2 className="mmk-title">{t('matchmaking:mode.choose')}</h2>
              <div className="mmk-mode-grid">
                <button type="button" className="mmk-mode dsh-c-green" onClick={() => startSearch('unranked')}>
                  <GameController size={44} weight="fill" />
                  <strong>{t('matchmaking:mode.unranked.label')}</strong>
                  <span>{t('matchmaking:mode.unranked.desc')}</span>
                </button>
                <button
                  type="button"
                  className={`mmk-mode dsh-c-yellow ${rankedLocked ? 'is-locked' : ''}`}
                  onClick={() => startSearch('ranked')}
                  disabled={rankedLocked}
                >
                  {rankedLocked ? <Lock size={44} weight="fill" /> : <Trophy size={44} weight="fill" />}
                  <strong>{t('matchmaking:mode.ranked.label')}</strong>
                  {rankedLocked && progress ? (
                    <span className="mmk-mode-progress">
                      <span className="mmk-mode-bar"><span style={{ width: `${(played / required) * 100}%` }} /></span>
                      {t('matchmaking:mode.locked', { count: Math.max(1, required - played) })}
                    </span>
                  ) : (
                    <span>{t('matchmaking:mode.ranked.desc')}</span>
                  )}
                </button>
              </div>
            </div>
          ) : (
            /* Buscando */
            <>
              <div className={`mmk-radar ${searching ? 'is-searching' : ''}`} aria-hidden="true">
                <span className="mmk-ring mmk-ring--1" />
                <span className="mmk-ring mmk-ring--2" />
                <span className="mmk-ring mmk-ring--3" />
                <span className="mmk-sweep" />
                <span className="mmk-blip mmk-blip--1" />
                <span className="mmk-blip mmk-blip--2" />
                <span className="mmk-blip mmk-blip--3" />
                <span className="mmk-orbit">
                  <span className="mmk-mystery mmk-mystery--1">?</span>
                  <span className="mmk-mystery mmk-mystery--2">?</span>
                  <span className="mmk-mystery mmk-mystery--3">?</span>
                </span>
                <span className="mmk-me">
                  <span className="mmk-avatar">{initial}</span>
                </span>
              </div>

              <h2 className="mmk-title">{t('matchmaking:searching')}</h2>
              <span className={`mmk-mode-badge is-${mode}`}>{t(`matchmaking:mode.${mode}.label`)}</span>
              <p className="mmk-sub">{t('matchmaking:searchingSub')}</p>

              <ul className="mmk-stats">
                <li className="mmk-stat dsh-c-yellow">
                  <Timer size={20} weight="fill" />
                  <strong className="mmk-time">{formatTime(queueTime)}</strong>
                  <span>{t('matchmaking:timeElapsed')}</span>
                </li>
                <li className="mmk-stat dsh-c-blue">
                  <Star size={20} weight="fill" />
                  <strong>{user?.rating ?? 300}</strong>
                  <span>{t('matchmaking:yourRating')}</span>
                </li>
                <li className="mmk-stat dsh-c-green">
                  <Users size={20} weight="fill" />
                  <strong>{queuePosition > 0 ? queuePosition : '—'}</strong>
                  <span>{t('matchmaking:playersInQueue')}</span>
                </li>
              </ul>

              {queueTime > 15 && <p className="mmk-expand">{t('matchmaking:expandedRange')}</p>}

              {Array.isArray(tips) && tips.length > 0 && (
                <div className="mmk-tip">
                  <span className="mmk-tip-label"><Lightbulb size={16} weight="fill" /> {t('matchmaking:tipsTitle')}</span>
                  <p key={tip} className="mmk-tip-text">{tips[tip % tips.length]}</p>
                </div>
              )}

              <button type="button" className="dsh-btn dsh-btn--ghost mmk-cancel" onClick={handleCancelSearch}>
                <X size={18} weight="bold" /> {t('matchmaking:cancelSearch')}
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
};
