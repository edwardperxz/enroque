/**
 * Sound Manager para ENROQUE
 *
 * Un solo AudioContext con dos buses que se silencian por separado:
 *   - efectos: fichas, cartas, piezas, jaques… sintetizados en el momento
 *     (ver audio/balatroSfx.ts),
 *   - música: la banda sonora (ver audio/music.ts).
 *
 * Las preferencias (música / efectos) se guardan en localStorage y cualquier
 * pantalla puede escuchar sus cambios con `subscribe`.
 */

import { playSfx, playCard as synthCard, type SfxBus, type SfxName, type CardLike } from './audio/balatroSfx';

type SoundName = SfxName;

export interface AudioPrefs {
  sfxMuted: boolean;
  musicMuted: boolean;
}

const PREFS_KEY = 'enroque-audio';

const loadPrefs = (): AudioPrefs => {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return { sfxMuted: !!p.sfxMuted, musicMuted: !!p.musicMuted };
    }
    // Migración: el ajuste antiguo "efectos de sonido" apagaba todo.
    const legacy = localStorage.getItem('enroque-settings');
    if (legacy && JSON.parse(legacy).soundEnabled === false) return { sfxMuted: true, musicMuted: true };
  } catch {
    /* sin almacenamiento */
  }
  return { sfxMuted: false, musicMuted: false };
};

/** Capturas seguidas en este margen suben de tono, como fichas que puntúan. */
const STREAK_WINDOW_MS = 9000;
/** Ningún efecto se repite más rápido que esto (evita dobles disparos). */
const MIN_REPEAT_MS = 40;
/** Mezcla: los efectos van por delante de la música. */
const SFX_LEVEL = 1.7;
const MUSIC_LEVEL = 0.7;

class SoundManager {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private bus: SfxBus | null = null;
  private volume = 0.6;
  private prefs: AudioPrefs = loadPrefs();
  private listeners = new Set<(prefs: AudioPrefs) => void>();
  private lastPlayed = new Map<string, number>();
  private streak = 0;
  private lastCapture = 0;

  /**
   * Crea el AudioContext. Puede llamarse antes de que el usuario toque la
   * página: el contexto queda suspendido y se reanuda con el primer gesto.
   */
  init(): void {
    if (this.ctx) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx: AudioContext = new AudioCtx();
      this.ctx = ctx;

      // Limitador suave al final: los momentos grandes no saturan.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 8;
      comp.ratio.value = 4;
      comp.attack.value = 0.003;
      comp.release.value = 0.2;
      comp.connect(ctx.destination);

      this.master = ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(comp);

      this.sfxGain = ctx.createGain();
      this.sfxGain.gain.value = this.prefs.sfxMuted ? 0 : SFX_LEVEL;
      this.sfxGain.connect(this.master);

      this.musicGain = ctx.createGain();
      this.musicGain.gain.value = this.prefs.musicMuted ? 0 : MUSIC_LEVEL;
      this.musicGain.connect(this.master);

      // Sala pequeña para los efectos.
      const verb = ctx.createConvolver();
      const len = Math.round(ctx.sampleRate * 1.1);
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = ir.getChannelData(ch);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
      }
      verb.buffer = ir;
      const wet = ctx.createGain();
      wet.gain.value = 0.22;
      wet.connect(verb);
      verb.connect(this.sfxGain);

      const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const nd = noise.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;

      this.bus = { ctx, out: this.sfxGain, wet, noise };

      this.armUnlock();
    } catch {
      console.warn('Web Audio API no disponible');
    }
  }

  /** El navegador solo deja sonar audio tras un gesto: se reanuda con el primero. */
  private armUnlock(): void {
    const unlock = () => {
      if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume();
      if (this.ctx?.state === 'running') {
        window.removeEventListener('pointerdown', unlock, true);
        window.removeEventListener('keydown', unlock, true);
        window.removeEventListener('touchend', unlock, true);
      }
    };
    window.addEventListener('pointerdown', unlock, true);
    window.addEventListener('keydown', unlock, true);
    window.addEventListener('touchend', unlock, true);
  }

  private ready(): SfxBus | null {
    if (this.prefs.sfxMuted) return null;
    if (!this.ctx) this.init();
    if (!this.ctx || !this.bus) return null;
    if (this.ctx.state !== 'running') {
      // Sin gesto en curso no se puede reanudar: no se acumulan sonidos
      // atrasados que luego saldrían todos de golpe.
      const activation = (navigator as any).userActivation;
      if (activation && !activation.isActive) return null;
      void this.ctx.resume();
    }
    return this.bus;
  }

  /** Reproduce un efecto por nombre. */
  play(name: SoundName): void {
    const bus = this.ready();
    if (!bus) return;
    const now = performance.now();
    if (now - (this.lastPlayed.get(name) ?? -Infinity) < MIN_REPEAT_MS) return;
    this.lastPlayed.set(name, now);

    if (name === 'capture') {
      this.streak = now - this.lastCapture < STREAK_WINDOW_MS ? this.streak + 1 : 0;
      this.lastCapture = now;
    }
    try {
      playSfx(bus, name, bus.ctx.currentTime + 0.005, this.streak);
    } catch {
      /* un efecto nunca debe romper la partida */
    }
  }

  /**
   * Sonido de la carta: el tipo marca el motivo, el color el timbre y el
   * valor la nota. Acepta la carta entera o solo su tipo.
   */
  playCard(card?: CardLike | string | null): void {
    const bus = this.ready();
    if (!bus) return;
    const c: CardLike | null = typeof card === 'string' ? { type: card } : card ?? null;
    const now = performance.now();
    if (now - (this.lastPlayed.get('card') ?? -Infinity) < MIN_REPEAT_MS) return;
    this.lastPlayed.set('card', now);
    try {
      synthCard(bus, c, bus.ctx.currentTime + 0.005);
    } catch {
      /* idem */
    }
  }

  // ==========================================
  // PREFERENCIAS
  // ==========================================

  getPrefs(): AudioPrefs {
    return { ...this.prefs };
  }

  private setPrefs(next: AudioPrefs): void {
    this.prefs = next;
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      /* sin almacenamiento */
    }
    const now = this.ctx?.currentTime ?? 0;
    this.sfxGain?.gain.setTargetAtTime(next.sfxMuted ? 0 : SFX_LEVEL, now, 0.03);
    this.musicGain?.gain.setTargetAtTime(next.musicMuted ? 0 : MUSIC_LEVEL, now, 0.15);
    this.listeners.forEach((fn) => fn({ ...next }));
  }

  setSfxMuted(muted: boolean): void {
    this.setPrefs({ ...this.prefs, sfxMuted: muted });
  }

  setMusicMuted(muted: boolean): void {
    this.setPrefs({ ...this.prefs, musicMuted: muted });
  }

  toggleMusic(): boolean {
    this.setMusicMuted(!this.prefs.musicMuted);
    return this.prefs.musicMuted;
  }

  /** Silencia o activa todo (música y efectos). */
  setMuted(muted: boolean): void {
    this.setPrefs({ sfxMuted: muted, musicMuted: muted });
  }

  /**
   * Botón de sonido de la partida, en un solo sitio y tres estados:
   * todo → solo efectos (sin música) → silencio → todo.
   */
  cycleGameAudio(): AudioPrefs {
    const { sfxMuted, musicMuted } = this.prefs;
    if (!sfxMuted && !musicMuted) this.setPrefs({ sfxMuted: false, musicMuted: true });
    else if (!sfxMuted && musicMuted) this.setPrefs({ sfxMuted: true, musicMuted: true });
    else this.setPrefs({ sfxMuted: false, musicMuted: false });
    return this.getPrefs();
  }

  /** Avisa al cambiar música o efectos. */
  subscribe(fn: (prefs: AudioPrefs) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Efectos silenciados (la voz del tutorial también lo sigue). */
  isMuted(): boolean {
    return this.prefs.sfxMuted;
  }

  isMusicMuted(): boolean {
    return this.prefs.musicMuted;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.master) this.master.gain.value = this.volume;
  }

  // ==========================================
  // SALIDAS PARA AUDIO GENERADO
  // ==========================================

  /** Bus de efectos (voz del caballo). null si Web Audio no está disponible. */
  getAudio(): { ctx: AudioContext; output: GainNode } | null {
    if (!this.ctx) this.init();
    if (!this.ctx || !this.sfxGain) return null;
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return { ctx: this.ctx, output: this.sfxGain };
  }

  /** Bus de música. */
  getMusicOutput(): { ctx: AudioContext; output: GainNode } | null {
    if (!this.ctx) this.init();
    if (!this.ctx || !this.musicGain) return null;
    return { ctx: this.ctx, output: this.musicGain };
  }
}

// Singleton
export const soundManager = new SoundManager();
