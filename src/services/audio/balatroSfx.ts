/**
 * Efectos de sonido de ENROQUE, estilo "mesa de cartas psicodélica" (Balatro):
 * fichas de cristal que tintinean, "dings" brillantes de multiplicador, cartas
 * que se deslizan con un fwip de cartulina, monedas, y acordes de órgano con
 * cinta bamboleante para los momentos grandes.
 *
 * Todo se sintetiza en el momento con Web Audio (no hay archivos que bajar) y
 * cada disparo lleva una pequeña variación al azar para que nunca suene igual.
 *
 * Cada carta suena distinta:
 *   - el TIPO decide el motivo (número, Reverse, Skip, +2, Wild),
 *   - el COLOR decide el timbre (rojo = multiplicador, azul = ficha de cristal,
 *     verde = marimba, amarillo = moneda de oro),
 *   - el VALOR (0-9) decide la nota dentro de la escala.
 */

export interface SfxBus {
  ctx: AudioContext;
  /** Salida seca de los efectos. */
  out: AudioNode;
  /** Envío a la reverb de los efectos. */
  wet: AudioNode;
  noise: AudioBuffer;
}

export type CardColorName = 'red' | 'blue' | 'green' | 'yellow';

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const rnd = (amount: number) => (Math.random() * 2 - 1) * amount;

/** Escala de las cartas numeradas: re dórico, 0 = la más grave. */
const CARD_SCALE = [62, 64, 65, 67, 69, 71, 72, 74, 76, 77];

// ── Bloques básicos ───────────────────────────────────────────

interface ToneOpts {
  t: number;
  freq: number;
  /** Frecuencia final (barrido exponencial). */
  to?: number;
  sweep?: number;
  type?: OscillatorType;
  dur: number;
  gain: number;
  attack?: number;
  detune?: number;
  /** Corte de un pasa-bajos opcional. */
  lp?: number;
  wet?: number;
  /** Vibrato en cents (bamboleo de cinta). */
  vibrato?: number;
}

function tone(b: SfxBus, o: ToneOpts): void {
  const { ctx } = b;
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, o.t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, o.t + (o.sweep ?? o.dur));
  if (o.detune) osc.detune.value = o.detune;

  let lfo: OscillatorNode | null = null;
  if (o.vibrato) {
    lfo = ctx.createOscillator();
    lfo.frequency.value = 5 + Math.random();
    const depth = ctx.createGain();
    depth.gain.value = 0;
    depth.gain.setValueAtTime(0, o.t);
    depth.gain.linearRampToValueAtTime(o.vibrato, o.t + Math.min(0.25, o.dur * 0.5));
    lfo.connect(depth);
    depth.connect(osc.detune);
  }

  const env = ctx.createGain();

  env.gain.value = 0;
  const a = o.attack ?? 0.004;
  env.gain.setValueAtTime(0.0001, o.t);
  env.gain.exponentialRampToValueAtTime(o.gain, o.t + a);
  env.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);

  let head: AudioNode = osc;
  if (o.lp) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lp;
    osc.connect(f);
    head = f;
  }
  head.connect(env);
  env.connect(b.out);
  if (o.wet) {
    const w = ctx.createGain();
    w.gain.value = o.wet;
    env.connect(w);
    w.connect(b.wet);
  }
  osc.start(o.t);
  osc.stop(o.t + o.dur + 0.05);
  if (lfo) {
    lfo.start(o.t);
    lfo.stop(o.t + o.dur + 0.05);
  }
}

interface NoiseOpts {
  t: number;
  dur: number;
  gain: number;
  type: BiquadFilterType;
  freq: number;
  to?: number;
  q?: number;
  attack?: number;
  wet?: number;
  /** Sube en vez de caer (ruido "al revés"). */
  swell?: boolean;
}

function noise(b: SfxBus, o: NoiseOpts): void {
  const { ctx } = b;
  const src = ctx.createBufferSource();
  src.buffer = b.noise;
  const f = ctx.createBiquadFilter();
  f.type = o.type;
  f.frequency.setValueAtTime(o.freq, o.t);
  if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, o.t + o.dur);
  f.Q.value = o.q ?? 1;
  const env = ctx.createGain();
  env.gain.value = 0;
  if (o.swell) {
    env.gain.setValueAtTime(0.0001, o.t);
    env.gain.exponentialRampToValueAtTime(o.gain, o.t + o.dur * 0.92);
    env.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
  } else {
    env.gain.setValueAtTime(0.0001, o.t);
    env.gain.exponentialRampToValueAtTime(o.gain, o.t + (o.attack ?? 0.002));
    env.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
  }
  src.connect(f);
  f.connect(env);
  env.connect(b.out);
  if (o.wet) {
    const w = ctx.createGain();
    w.gain.value = o.wet;
    env.connect(w);
    w.connect(b.wet);
  }
  src.start(o.t, Math.random() * 0.7);
  src.stop(o.t + o.dur + 0.02);
}

// ── Timbres de la casa ────────────────────────────────────────

/** Ficha de cristal: el "tink" de las fichas al puntuar. */
export function chip(b: SfxBus, t: number, midi: number, level = 1): void {
  const f = hz(midi + 12);
  tone(b, { t, freq: f, dur: 0.32, gain: 0.16 * level, wet: 0.35 });
  tone(b, { t, freq: f * 2.76, dur: 0.12, gain: 0.05 * level, wet: 0.3 });
  tone(b, { t, freq: f * 5.4, dur: 0.05, gain: 0.025 * level });
  noise(b, { t, dur: 0.018, gain: 0.05 * level, type: 'highpass', freq: 6500 });
}

/** "Ding" de multiplicador: brillante, con un leve empujón de tono al entrar. */
export function mult(b: SfxBus, t: number, midi: number, level = 1): void {
  const f = hz(midi + 12);
  tone(b, { t, freq: f * 0.97, to: f, sweep: 0.03, type: 'square', dur: 0.42, gain: 0.06 * level, lp: 3200, wet: 0.35, vibrato: 12 });
  tone(b, { t, freq: f * 2, dur: 0.3, gain: 0.07 * level, wet: 0.3 });
  tone(b, { t, freq: f / 2, type: 'triangle', dur: 0.2, gain: 0.07 * level });
}

/** Marimba: barra de madera afinada. */
function marimba(b: SfxBus, t: number, midi: number, level = 1): void {
  const f = hz(midi);
  tone(b, { t, freq: f, dur: 0.5, gain: 0.2 * level, wet: 0.25 });
  tone(b, { t, freq: f * 4, dur: 0.08, gain: 0.06 * level });
  tone(b, { t, freq: f * 10, dur: 0.02, gain: 0.03 * level });
}

/** Moneda de oro que choca contra otra. */
export function coin(b: SfxBus, t: number, level = 1, pitch = 0): void {
  const base = 2637 * Math.pow(2, (pitch + rnd(0.6)) / 12);
  tone(b, { t, freq: base, dur: 0.22, gain: 0.06 * level, wet: 0.4 });
  tone(b, { t, freq: base * 1.5, dur: 0.16, gain: 0.04 * level, wet: 0.4 });
  tone(b, { t: t + 0.045, freq: base * 1.335, dur: 0.3, gain: 0.05 * level, wet: 0.4 });
  tone(b, { t: t + 0.045, freq: base * 2.01, dur: 0.12, gain: 0.025 * level });
  noise(b, { t, dur: 0.02, gain: 0.06 * level, type: 'highpass', freq: 8000 });
}

/** Carta que se desliza sobre el tapete: fwip de cartulina con tic final. */
export function fwip(b: SfxBus, t: number, level = 1, up = true): void {
  const from = up ? 1400 + rnd(200) : 5200 + rnd(400);
  const to = up ? 5200 + rnd(400) : 1400 + rnd(200);
  noise(b, { t, dur: 0.075, gain: 0.22 * level, type: 'bandpass', freq: from, to, q: 1.4, attack: 0.012 });
  noise(b, { t: t + 0.06, dur: 0.012, gain: 0.12 * level, type: 'highpass', freq: 5000 });
}

/** Pieza que se apoya: golpe redondo y blando, con un clic de tapete. */
function thock(b: SfxBus, t: number, level = 1, pitch = 0): void {
  const f = 230 * Math.pow(2, pitch / 12);
  tone(b, { t, freq: f, to: f * 0.5, sweep: 0.05, dur: 0.11, gain: 0.42 * level });
  tone(b, { t, freq: f * 2.3, to: f * 1.4, sweep: 0.03, type: 'triangle', dur: 0.05, gain: 0.08 * level });
  noise(b, { t, dur: 0.025, gain: 0.12 * level, type: 'lowpass', freq: 2600 });
}

/** Acorde de órgano con cinta bamboleante (momentos grandes). */
function organ(b: SfxBus, t: number, notes: number[], dur: number, level = 1, bend = 0): void {
  for (const n of notes) {
    const f = hz(n);
    for (const [type, det, g] of [['sawtooth', -9, 0.5], ['square', 8, 0.35], ['sine', 1200, 0.3]] as const) {
      tone(b, {
        t,
        freq: f,
        to: bend ? f * Math.pow(2, bend / 12) : undefined,
        sweep: dur * 0.9,
        type,
        detune: det,
        dur,
        attack: 0.03,
        gain: 0.028 * level * g * 2,
        lp: bend < 0 ? 1400 : 2400,
        wet: 0.45,
        vibrato: 14,
      });
    }
  }
}

/** Voz de "cristal" según el color de la carta. */
function colorVoice(b: SfxBus, t: number, color: CardColorName | undefined, midi: number, level = 1): void {
  switch (color) {
    case 'red': mult(b, t, midi, level); break;
    case 'green': marimba(b, t, midi + 12, level); break;
    case 'yellow': chip(b, t, midi, level * 0.8); coin(b, t + 0.03, level * 0.6, midi - 74); break;
    case 'blue':
    default: chip(b, t, midi, level);
  }
}

// ── Cartas ───────────────────────────────────────────────────

export interface CardLike {
  type?: string | null;
  color?: string | null;
  value?: number | null;
}

export function playCard(b: SfxBus, card: CardLike | null | undefined, t: number): void {
  const color = (card?.color ?? undefined) as CardColorName | undefined;
  const type = card?.type ?? 'number';
  switch (type) {
    case 'number': {
      const v = Math.max(0, Math.min(9, card?.value ?? 4));
      const midi = CARD_SCALE[v];
      fwip(b, t);
      colorVoice(b, t + 0.07, color, midi);
      // Cuanto más alta la carta, más "fichas" suenan detrás.
      if (v >= 5) colorVoice(b, t + 0.15, color, midi + 7, 0.45);
      if (v >= 8) colorVoice(b, t + 0.22, color, midi + 12, 0.3);
      break;
    }
    case 'reverse': {
      // Platillo al revés que se recoge, y el motivo baja-y-sube.
      noise(b, { t, dur: 0.32, gain: 0.12, type: 'highpass', freq: 9000, to: 2500, swell: true, wet: 0.3 });
      tone(b, { t, freq: 300, to: 900, sweep: 0.3, type: 'triangle', dur: 0.3, gain: 0.05, attack: 0.25 });
      fwip(b, t + 0.3, 1, false);
      colorVoice(b, t + 0.34, color, 74);
      colorVoice(b, t + 0.44, color, 69, 0.8);
      colorVoice(b, t + 0.54, color, 74, 0.7);
      break;
    }
    case 'skip': {
      // Un salto: blip que sube y la ficha llega un "tiempo" después.
      fwip(b, t);
      tone(b, { t: t + 0.06, freq: 520, to: 1560, sweep: 0.08, type: 'square', dur: 0.1, gain: 0.05, lp: 3000 });
      noise(b, { t: t + 0.07, dur: 0.012, gain: 0.08, type: 'highpass', freq: 6000 });
      colorVoice(b, t + 0.26, color, 81);
      break;
    }
    case 'draw-two': {
      // Dos cartas que caen y dos dings de "+".
      fwip(b, t);
      fwip(b, t + 0.09, 0.85);
      colorVoice(b, t + 0.18, color, 69);
      mult(b, t + 0.3, 76, 0.9);
      mult(b, t + 0.3, 81, 0.5);
      break;
    }
    case 'wild': {
      wild(b, t);
      break;
    }
    default:
      fwip(b, t);
      mult(b, t + 0.07, 74);
  }
}

/** Comodín: arpegio por los cuatro colores con brillo policromado. */
export function wild(b: SfxBus, t: number): void {
  fwip(b, t);
  const arp = [62, 66, 69, 74, 78, 81];
  const voices: CardColorName[] = ['red', 'blue', 'green', 'yellow', 'blue', 'red'];
  arp.forEach((m, i) => colorVoice(b, t + 0.06 + i * 0.05, voices[i], m, 0.55));
  organ(b, t + 0.06, [62, 69, 74, 78], 0.9, 0.7);
  noise(b, { t: t + 0.08, dur: 0.6, gain: 0.04, type: 'bandpass', freq: 7000, to: 11000, q: 3, wet: 0.6 });
}

// ── Catálogo de efectos ───────────────────────────────────────

export type SfxName =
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

/**
 * Dispara un efecto. `streak` sube la afinación de capturas seguidas (como
 * las fichas que van subiendo de tono al puntuar una mano).
 */
export function playSfx(b: SfxBus, name: SfxName, t: number, streak = 0): void {
  switch (name) {
    case 'move': {
      thock(b, t, 1, rnd(1.2));
      chip(b, t + 0.012, [74, 76, 79, 81][Math.floor(Math.random() * 4)], 0.18);
      break;
    }
    case 'capture': {
      const up = Math.min(streak, 7) * 2;
      thock(b, t, 1.2, -3 + rnd(0.5));
      noise(b, { t, dur: 0.05, gain: 0.16, type: 'bandpass', freq: 1800, q: 2 });
      coin(b, t + 0.03, 1, up);
      mult(b, t + 0.09, 74 + up, 0.55);
      break;
    }
    case 'king-capture': {
      // Golpe grave, cristal que estalla y acorde de órgano que se viene abajo.
      tone(b, { t, freq: 110, to: 38, sweep: 0.5, dur: 0.7, gain: 0.5 });
      noise(b, { t, dur: 0.5, gain: 0.22, type: 'highpass', freq: 3500, to: 1500, wet: 0.5 });
      for (let i = 0; i < 9; i++) chip(b, t + 0.02 + i * 0.035 + rnd(0.01), 93 - i * 2 + rnd(1), 0.4);
      organ(b, t + 0.05, [50, 57, 62, 65, 69], 1.6, 1.1, -5);
      mult(b, t + 0.05, 74, 1);
      break;
    }
    case 'check': {
      // Tensión: díada de tritono bamboleante y una campanita de aviso.
      for (const [m, d] of [[45, -8], [51, 9]] as const) {
        tone(b, { t, freq: hz(m), type: 'square', detune: d, dur: 0.6, attack: 0.04, gain: 0.07, lp: 900, vibrato: 30, wet: 0.3 });
      }
      mult(b, t + 0.02, 81, 0.8);
      mult(b, t + 0.16, 87, 0.6);
      break;
    }
    case 'card-draw':
      playCard(b, { type: 'number', color: 'blue', value: 4 + Math.floor(Math.random() * 3) }, t);
      break;
    case 'special-card':
      fwip(b, t);
      mult(b, t + 0.07, 74);
      mult(b, t + 0.17, 81, 0.6);
      break;
    case 'reverse':
    case 'skip':
    case 'draw-two':
      playCard(b, { type: name, color: 'red' }, t);
      break;
    case 'wild-draw':
      wild(b, t);
      break;
    case 'wild-apply': {
      tone(b, { t, freq: 400, to: 1600, sweep: 0.35, type: 'triangle', dur: 0.4, gain: 0.06, attack: 0.3, wet: 0.5 });
      [74, 78, 81, 86].forEach((m, i) => chip(b, t + 0.32 + i * 0.045, m, 0.7));
      organ(b, t + 0.32, [62, 66, 69, 73], 0.8, 0.6);
      break;
    }
    case 'wild-deck': {
      // Barajar: ráfaga de fwips.
      for (let i = 0; i < 7; i++) fwip(b, t + i * 0.045 + rnd(0.008), 0.55 + Math.random() * 0.3, i % 2 === 0);
      chip(b, t + 0.36, 81, 0.6);
      break;
    }
    case 'victory': {
      // Fichas que suben, acorde de órgano y lluvia de monedas.
      [62, 66, 69, 74, 78, 81, 86].forEach((m, i) => chip(b, t + i * 0.075, m, 0.9));
      mult(b, t + 0.55, 86, 1);
      organ(b, t + 0.55, [50, 62, 66, 69, 73, 76], 2.2, 1.2);
      tone(b, { t: t + 0.55, freq: hz(38), type: 'triangle', dur: 1.6, gain: 0.22 });
      for (let i = 0; i < 10; i++) coin(b, t + 0.7 + i * 0.09 + rnd(0.03), 0.6, rnd(3));
      break;
    }
    case 'defeat': {
      // Cinta que se frena: el acorde se hunde y la melodía baja.
      organ(b, t, [50, 57, 62, 65], 2.2, 1, -12);
      [69, 65, 62, 57].forEach((m, i) =>
        tone(b, { t: t + 0.1 + i * 0.32, freq: hz(m + 12), to: hz(m + 11), sweep: 0.3, type: 'square', dur: 0.4, gain: 0.05, lp: 1600, vibrato: 25, wet: 0.5 }),
      );
      tone(b, { t, freq: hz(38), to: hz(26), sweep: 2, type: 'triangle', dur: 2.2, gain: 0.25 });
      break;
    }
    case 'draw': {
      // Tablas: acorde suspendido, ni gana ni pierde.
      [62, 67, 69, 74].forEach((m, i) => chip(b, t + i * 0.09, m, 0.7));
      organ(b, t + 0.36, [50, 62, 67, 69], 1.6, 0.9);
      break;
    }
    case 'button-click': {
      const f = 950 + rnd(80);
      tone(b, { t, freq: f, to: f * 0.55, sweep: 0.03, dur: 0.05, gain: 0.24 });
      noise(b, { t, dur: 0.012, gain: 0.08, type: 'highpass', freq: 5000 });
      break;
    }
    case 'copy-code':
      coin(b, t, 1, 0);
      chip(b, t + 0.06, 81, 0.6);
      break;
    case 'opponent-joined':
      chip(b, t, 69, 0.8);
      chip(b, t + 0.1, 76, 0.8);
      mult(b, t + 0.2, 81, 0.6);
      break;
    case 'timer-warning':
      for (let i = 0; i < 2; i++) {
        noise(b, { t: t + i * 0.18, dur: 0.02, gain: 0.22, type: 'bandpass', freq: 3200, q: 4 });
        tone(b, { t: t + i * 0.18, freq: 880, type: 'square', dur: 0.12, gain: 0.08, lp: 2200, vibrato: 20 });
      }
      break;
    case 'block': {
      // "No se puede": zumbido grave y desafinado.
      for (const d of [0, 6]) tone(b, { t, freq: 110 + d, type: 'square', dur: 0.16, gain: 0.07, lp: 700 });
      thock(b, t, 0.6, -6);
      break;
    }
  }
}
