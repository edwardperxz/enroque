/**
 * Director de la banda sonora: decide qué tema suena y hace los fundidos.
 *
 * - `setTrack` lo llama el router según la pantalla (tema principal en todas
 *   las secciones salvo las que tienen tema propio: partida, partida contra
 *   la IA y ranking).
 * - Sigue el silencio de la música de soundManager: al silenciar se para el
 *   tema (no consume CPU) y al reactivar vuelve a empezar con fundido.
 * - El navegador no deja sonar audio hasta el primer gesto: si el contexto está
 *   suspendido, el tema arranca con el primer toque o tecla.
 */

import { soundManager } from '../soundManager';
import { TrackPlayer, type TrackId } from './balatroMusic';

export type { TrackId };

let wanted: TrackId | null = null;
let player: TrackPlayer | null = null;
let wired = false;

const sync = () => {
  const target = soundManager.isMusicMuted() ? null : wanted;
  if (player && player.id === target && player.playing) return;

  if (player && player.id !== target) {
    player.stop(target ? 1.0 : 0.4);
    player = null;
  }
  if (!target) return;

  const audio = soundManager.getMusicOutput();
  if (!audio) return;
  if (audio.ctx.state !== 'running') {
    // Se intentará otra vez en el primer gesto.
    return;
  }
  player = new TrackPlayer(audio.ctx, audio.output, target);
  player.start();
};

const wire = () => {
  if (wired) return;
  wired = true;
  soundManager.init();
  soundManager.subscribe(() => sync());
  const onGesture = () => {
    const audio = soundManager.getMusicOutput();
    if (!audio) return;
    const resume = audio.ctx.state === 'running' ? Promise.resolve() : audio.ctx.resume();
    void resume.then(() => {
      sync();
      if (audio.ctx.state === 'running') {
        window.removeEventListener('pointerdown', onGesture, true);
        window.removeEventListener('keydown', onGesture, true);
        window.removeEventListener('touchend', onGesture, true);
      }
    });
  };
  window.addEventListener('pointerdown', onGesture, true);
  window.addEventListener('keydown', onGesture, true);
  window.addEventListener('touchend', onGesture, true);
  // Pestaña oculta mucho rato: el navegador puede suspender el contexto.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) sync();
  });
};

export const music = {
  /** Pide un tema (null = sin música). */
  setTrack(id: TrackId | null): void {
    wire();
    wanted = id;
    sync();
  },

  /** Tema que suena ahora (null si no hay música). */
  current(): TrackId | null {
    return player?.playing ? player.id : null;
  },

  /** Baja la música un momento (la voz del caballo del tutorial). */
  duck(seconds: number): void {
    player?.duck(seconds);
  },
};

/** Tema según la ruta. */
export const trackForPath = (path: string): TrackId => {
  if (path.startsWith('/game/ai-') || path.startsWith('/probar')) return 'ai';
  if (path.startsWith('/game/') || path.startsWith('/spectate/')) return 'game';
  if (path.startsWith('/rankings')) return 'ranking';
  return 'main';
};
