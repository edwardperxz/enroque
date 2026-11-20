import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ChartBar, ArrowsClockwise, MagnifyingGlass, House, ArrowCounterClockwise } from '@phosphor-icons/react';
import { useAuth } from '../../../contexts/AuthContext';
import { socketService } from '../../../services/socketService';
import { soundManager } from '../../../services/soundManager';
import userService from '../../../services/userService';
import './GameEndScreen.css';

interface RatingUpdate { userId: string; before: number; after: number }

/**
 * El servidor emite `game:rating` justo después del estado final; se guarda aquí
 * (listener a nivel de módulo) por si llega antes de que la pantalla se monte.
 */
const ratingCache = new Map<string, RatingUpdate[]>();
const ratingSubs = new Set<() => void>();
socketService.on('game:rating', (d: { gameId?: string; ratings?: RatingUpdate[] }) => {
  if (!d?.gameId || !Array.isArray(d.ratings)) return;
  ratingCache.set(d.gameId, d.ratings);
  ratingSubs.forEach((fn) => fn());
});

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Contador animado de 0 al delta (directo al valor final con movimiento reducido). */
const RatingDelta: React.FC<{ update: RatingUpdate }> = ({ update }) => {
  const { t } = useTranslation();
  const delta = update.after - update.before;
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? delta : 0));
  useEffect(() => {
    if (prefersReducedMotion() || delta === 0) { setShown(delta); return; }
    const duration = 900;
    const start = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setShown(Math.round(delta * eased));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [delta]);
  const sign = shown > 0 ? '+' : shown < 0 ? '−' : '±';
  const tone = delta > 0 ? 'is-up' : delta < 0 ? 'is-down' : 'is-flat';
  return (
    <div className={`ges-rating ${tone}`} aria-live="polite">
      <span className="ges-rating-label">{t('game:endScreen.rating')}</span>
      <span className="ges-rating-delta" aria-label={t('game:endScreen.ratingChange', { before: update.before, after: update.after })}>
        {sign}{Math.abs(shown)}
      </span>
      <span className="ges-rating-total">{update.before} → {update.after}</span>
    </div>
  );
};

type RematchState = 'idle' | 'sent' | 'received' | 'declined' | 'creating';

export interface GameEndScreenProps {
  gameId: string;
  outcome: 'win' | 'loss' | 'draw';
  title: string;
  resultText: string;
  /** PRIVATE, MATCHMAKED (ranked) o UNRANKED; undefined en partidas contra la IA. */
  matchType?: string | null;
  isVsAI: boolean;
}

/** Pantalla de fin de partida (con cuenta): motivo, cambio de rating, revancha y salidas. */
export const GameEndScreen: React.FC<GameEndScreenProps> = ({ gameId, outcome, title, resultText, matchType, isVsAI }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [ratings, setRatings] = useState<RatingUpdate[] | undefined>(() => ratingCache.get(gameId));
  const [rematch, setRematch] = useState<RematchState>('idle');
  const navigatedRef = useRef(false);

  const canRematch = !isVsAI && matchType === 'PRIVATE';
  const mmMode = matchType === 'MATCHMAKED' ? 'ranked' : matchType === 'UNRANKED' ? 'unranked' : null;

  useEffect(() => {
    const sync = () => setRatings(ratingCache.get(gameId));
    ratingSubs.add(sync);
    sync();
    return () => { ratingSubs.delete(sync); };
  }, [gameId]);

  // Respaldo: si el evento `game:rating` no llegó (rendición, recarga, reconexión),
  // se lee el cambio del historial y el rating actual del perfil.
  useEffect(() => {
    if (matchType !== 'MATCHMAKED' || !user?.id) return;
    let cancelled = false;
    const timers: number[] = [];
    const tryFetch = async (attempt: number) => {
      if (cancelled || ratingCache.get(gameId)?.some((r) => r.userId === user.id)) return;
      try {
        const [history, profile] = await Promise.all([userService.getMatchHistory(10), userService.getMyProfile()]);
        const rec = history.find((h) => h.id === gameId);
        if (cancelled || ratingCache.get(gameId)?.some((r) => r.userId === user.id)) return;
        if (rec && rec.ratingChange != null) {
          const update = { userId: user.id, before: profile.rating - rec.ratingChange, after: profile.rating };
          ratingCache.set(gameId, [...(ratingCache.get(gameId) ?? []), update]);
          setRatings(ratingCache.get(gameId));
          return;
        }
      } catch { /* reintenta */ }
      if (attempt < 3) timers.push(window.setTimeout(() => tryFetch(attempt + 1), 1500));
    };
    timers.push(window.setTimeout(() => tryFetch(0), 1200));
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  }, [gameId, matchType, user?.id]);

  useEffect(() => {
    if (!canRematch) return;
    const mine = (d: any) => d?.gameId === gameId;
    const onOffered = (d: any) => { if (mine(d)) setRematch(d.fromUserId !== user?.id ? 'received' : 'sent'); };
    const onDeclined = (d: any) => {
      if (!mine(d)) return;
      // Caducada o cancelada: se puede volver a proponer; rechazada: queda el aviso
      setRematch(d.reason ? 'idle' : 'declined');
    };
    const onReady = (d: any) => {
      if (!mine(d) || navigatedRef.current || typeof d.roomCode !== 'string') return;
      navigatedRef.current = true;
      // La sala de espera fija la sesión de la sala y entra a la partida (ya en juego)
      navigate(`/rooms/${d.roomCode}/waiting`, { replace: true });
    };
    socketService.on('game:rematch-offered', onOffered);
    socketService.on('game:rematch-declined', onDeclined);
    socketService.on('game:rematch-ready', onReady);
    return () => {
      socketService.off('game:rematch-offered', onOffered);
      socketService.off('game:rematch-declined', onDeclined);
      socketService.off('game:rematch-ready', onReady);
    };
  }, [canRematch, gameId, navigate, user?.id]);

  const click = (fn: () => void) => () => { soundManager.play('button-click'); fn(); };
  const myRating = ratings?.find((r) => r.userId === user?.id);

  return (
    <div className="modal-overlay fade-in">
      <div
        className={`modal-card ges-card ${outcome === 'win' ? 'modal-win' : outcome === 'loss' ? 'modal-danger' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-finished-title"
      >
        <img src="/logo-principal.svg" alt="" className="modal-logo" />
        <h2 className="modal-title" id="modal-finished-title">{title}</h2>
        <p className="modal-text">{resultText}</p>

        {matchType === 'MATCHMAKED' && myRating && <RatingDelta update={myRating} />}

        {canRematch && rematch === 'received' && (
          <div className="ges-rematch-offer" role="alert">
            <span>{t('game:endScreen.rematchOffered')}</span>
            <div className="ges-rematch-actions">
              <button
                className="modal-btn modal-btn-primary"
                onClick={click(() => { setRematch('creating'); socketService.send('game:rematch-accept', { gameId }); })}
              >
                {t('game:endScreen.accept')}
              </button>
              <button
                className="modal-btn modal-btn-secondary"
                onClick={click(() => { setRematch('idle'); socketService.send('game:rematch-decline', { gameId }); })}
              >
                {t('game:endScreen.decline')}
              </button>
            </div>
          </div>
        )}
        {canRematch && rematch === 'declined' && <p className="ges-note">{t('game:endScreen.rematchDeclined')}</p>}

        <div className="modal-actions">
          {canRematch && rematch !== 'received' && (
            <button
              className="modal-btn modal-btn-primary"
              disabled={rematch === 'sent' || rematch === 'creating' || rematch === 'declined'}
              onClick={click(() => { setRematch('sent'); socketService.send('game:rematch-offer', { gameId }); })}
            >
              <ArrowsClockwise size={18} weight="bold" />{' '}
              {rematch === 'sent' ? t('game:endScreen.rematchWaiting') : rematch === 'creating' ? t('game:endScreen.rematchCreating') : t('game:endScreen.rematch')}
            </button>
          )}
          {mmMode && (
            <button className="modal-btn modal-btn-primary" onClick={click(() => navigate(`/matchmaking?mode=${mmMode}`))}>
              <MagnifyingGlass size={18} weight="bold" /> {t('game:endScreen.findAnother')}
            </button>
          )}
          {isVsAI && (
            <button className="modal-btn modal-btn-secondary" onClick={click(() => navigate('/play-ai'))}>
              <ArrowCounterClockwise size={18} weight="bold" /> {t('game:modals.playAgain')}
            </button>
          )}
          <button className="modal-btn modal-btn-secondary" onClick={click(() => navigate(`/analysis/${gameId}`))}>
            <ChartBar size={18} weight="fill" /> {t('game:modals.analyze')}
          </button>
          <button className="modal-btn modal-btn-secondary" onClick={click(() => navigate('/dashboard'))}>
            <House size={18} weight="bold" /> {t('game:endScreen.home')}
          </button>
        </div>
      </div>
    </div>
  );
};
