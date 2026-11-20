import { useEffect, useRef } from 'react';
import { soundManager } from '../../../services/soundManager';

/**
 * Aviso de fin de turno: en los últimos 20 s marca <body data-turn-alert>
 * ("amber" 20-11, "red" 10-1) para que game.css coloree y pulse el reloj.
 * Al entrar en los 20 s del turno propio vibra una vez y suena un aviso suave
 * (soundManager ya respeta el mute).
 */
export function useTurnAlert(timer: number | null, isMyTurn: boolean): void {
  const firedRef = useRef(false);
  const level = timer !== null && timer > 0 && timer <= 20 ? (timer <= 10 ? 'red' : 'amber') : null;

  useEffect(() => {
    if (level) document.body.dataset.turnAlert = level;
    else delete document.body.dataset.turnAlert;
  }, [level]);
  useEffect(() => () => { delete document.body.dataset.turnAlert; }, []);

  useEffect(() => {
    if (timer === null || timer > 20) { firedRef.current = false; return; }
    if (timer <= 0 || firedRef.current || !isMyTurn) return;
    firedRef.current = true;
    try { navigator.vibrate?.(200); } catch { /* sin vibración */ }
    soundManager.play('timer-warning');
  }, [timer, isMyTurn]);
}
