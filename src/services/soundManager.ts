/**
 * Sound Manager para ENROQUE
 *
 * Reproduce el banco Foley de /public/sounds. Cada sonido cuenta lo que pasa en
 * la mesa: la pieza que se apoya, el choque de una captura, el rey que cae, la
 * carta que se voltea, el tablero que gira con un Reverse, el reloj que pasa el
 * turno con un Skip, las dos piezas que vuelven con un +2… Cada sonido tiene varias tomas y en
 * cada reproducción se elige una distinta, con una mínima variación de tono y
 * de nivel, para que nunca suene dos veces exactamente igual.
 *
 * Los archivos se generan con scripts/audio/foley.py.
 */

type SoundName =
  | 'move'
  | 'capture'
  | 'card-draw'
  | 'special-card'
  | 'king-capture'
  | 'victory'
  | 'defeat'
  | 'button-click'
  | 'copy-code'
  | 'opponent-joined'
  | 'check'
  | 'wild-draw'
  | 'wild-apply'
  | 'wild-deck'
  | 'draw'
  | 'timer-warning'
  | 'block'
  | 'reverse'
  | 'skip'
  | 'draw-two';

interface SoundSpec {
  /** Número de tomas: /sounds/<nombre>-1.mp3 … -N.mp3 */
  takes: number;
  /** Variación máxima de velocidad de reproducción (±). 0 en piezas musicales. */
  pitch: number;
  /** Ganancia base de la mezcla. */
  gain: number;
}

const SOUNDS: Record<SoundName, SoundSpec> = {
  move: { takes: 6, pitch: 0.03, gain: 1 },
  capture: { takes: 4, pitch: 0.025, gain: 1 },
  'king-capture': { takes: 2, pitch: 0.015, gain: 1 },
  'card-draw': { takes: 4, pitch: 0.04, gain: 1 },
  'special-card': { takes: 3, pitch: 0.03, gain: 1 },
  reverse: { takes: 2, pitch: 0.02, gain: 1 },
  skip: { takes: 2, pitch: 0.02, gain: 1 },
  'draw-two': { takes: 2, pitch: 0.02, gain: 1 },
  'wild-draw': { takes: 2, pitch: 0, gain: 1 },
  'wild-apply': { takes: 2, pitch: 0, gain: 1 },
  'wild-deck': { takes: 2, pitch: 0.04, gain: 1 },
  'button-click': { takes: 4, pitch: 0.05, gain: 0.9 },
  'copy-code': { takes: 2, pitch: 0.03, gain: 1 },
  'opponent-joined': { takes: 2, pitch: 0.01, gain: 0.9 },
  check: { takes: 2, pitch: 0.02, gain: 1 },
  'timer-warning': { takes: 1, pitch: 0.01, gain: 1 },
  block: { takes: 3, pitch: 0.03, gain: 1 },
  victory: { takes: 1, pitch: 0, gain: 1 },
  defeat: { takes: 1, pitch: 0, gain: 1 },
  draw: { takes: 1, pitch: 0, gain: 1 },
};

const BASE_URL = `${import.meta.env.BASE_URL ?? '/'}sounds/`;
/** Si la toma tarda más que esto en estar lista, se descarta (sonaría a destiempo). */
const MAX_LATE_MS = 250;

class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume: number = 0.5;
  private muted: boolean = false;
  private initialized: boolean = false;
  private buffers = new Map<SoundName, AudioBuffer[]>();
  private loading = new Map<SoundName, Promise<AudioBuffer[]>>();
  private lastTake = new Map<SoundName, number>();

  /**
   * Inicializa el AudioContext (debe llamarse después de interacción del usuario)
   * y empieza a cargar el banco en segundo plano.
   */
  init(): void {
    if (this.initialized) return;

    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.initialized = true;
      // Primero los de interfaz y tablero; el resto, después.
      const order: SoundName[] = ['button-click', 'move', 'capture', 'card-draw', 'check', 'reverse', 'skip', 'draw-two'];
      for (const name of order) void this.load(name);
      for (const name of Object.keys(SOUNDS) as SoundName[]) {
        if (!order.includes(name)) void this.load(name);
      }
    } catch (e) {
      console.warn('Web Audio API no disponible');
    }
  }

  /**
   * Reproduce un sonido por nombre
   */
  play(name: SoundName): void {
    if (this.muted || !this.initialized || !this.ctx) return;

    // Resume context if suspended (browser policy)
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const ready = this.buffers.get(name);
    if (ready) {
      this.start(name, ready);
      return;
    }
    const requested = performance.now();
    void this.load(name).then((takes) => {
      if (performance.now() - requested <= MAX_LATE_MS) this.start(name, takes);
    });
  }

  /**
   * Sonido de la carta según su tipo: número, Reverse, Skip, +2 o Wild.
   */
  playCard(type?: string | null): void {
    switch (type) {
      case 'wild': this.play('wild-draw'); break;
      case 'reverse': this.play('reverse'); break;
      case 'skip': this.play('skip'); break;
      case 'draw-two': this.play('draw-two'); break;
      case 'number':
      case undefined:
      case null: this.play('card-draw'); break;
      default: this.play('special-card');
    }
  }

  // ==========================================
  // CARGA
  // ==========================================

  private load(name: SoundName): Promise<AudioBuffer[]> {
    const existing = this.loading.get(name);
    if (existing) return existing;
    const spec = SOUNDS[name];
    const urls = Array.from({ length: spec.takes }, (_, i) => `${BASE_URL}${name}-${i + 1}.mp3`);
    const promise = Promise.all(urls.map((url) => this.fetchBuffer(url)))
      .then((list) => {
        const takes = list.filter((b): b is AudioBuffer => !!b);
        if (takes.length) this.buffers.set(name, takes);
        return takes;
      });
    this.loading.set(name, promise);
    return promise;
  }

  private async fetchBuffer(url: string): Promise<AudioBuffer | null> {
    if (!this.ctx) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const data = await res.arrayBuffer();
      const decoded = await new Promise<AudioBuffer>((resolve, reject) => {
        // Forma con callbacks: Safari antiguo no devuelve promesa.
        this.ctx!.decodeAudioData(data, resolve, reject);
      });
      return this.trimLead(decoded);
    } catch {
      return null;
    }
  }

  /**
   * El MP3 añade un relleno de silencio al principio (retardo del códec).
   * Se recorta para que el golpe suene justo al hacer la jugada.
   */
  private trimLead(buffer: AudioBuffer): AudioBuffer {
    if (!this.ctx) return buffer;
    const data = buffer.getChannelData(0);
    const threshold = 0.002; // ≈ -54 dBFS, por encima del tono de sala
    let first = 0;
    while (first < data.length && Math.abs(data[first]) < threshold) first++;
    const start = Math.max(0, first - Math.round(buffer.sampleRate * 0.0015));
    if (start === 0 || start >= data.length) return buffer;
    const out = this.ctx.createBuffer(buffer.numberOfChannels, buffer.length - start, buffer.sampleRate);
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      out.copyToChannel(buffer.getChannelData(ch).subarray(start), ch);
    }
    return out;
  }

  // ==========================================
  // REPRODUCCIÓN
  // ==========================================

  private start(name: SoundName, takes: AudioBuffer[]): void {
    if (!this.ctx || !this.masterGain || !takes.length || this.muted) return;
    const spec = SOUNDS[name];

    // Toma distinta de la anterior (round-robin aleatorio)
    let i = Math.floor(Math.random() * takes.length);
    if (takes.length > 1 && i === this.lastTake.get(name)) i = (i + 1) % takes.length;
    this.lastTake.set(name, i);

    const source = this.ctx.createBufferSource();
    source.buffer = takes[i];
    if (spec.pitch) source.playbackRate.value = 1 + (Math.random() * 2 - 1) * spec.pitch;

    const gain = this.ctx.createGain();
    gain.gain.value = spec.gain * (0.88 + Math.random() * 0.12);

    source.connect(gain);
    gain.connect(this.masterGain);
    source.start();
  }

  // ==========================================
  // CONTROLES
  // ==========================================

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.masterGain) {
      this.masterGain.gain.value = this.volume;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    return this.muted;
  }

  isMuted(): boolean {
    return this.muted;
  }
}

// Singleton
export const soundManager = new SoundManager();
