/**
 * Voz del caballo del tutorial: un balbuceo de sílabas sin palabras, al estilo
 * de los personajes que "hablan" con murmullos cortos y cómicos en lugar de
 * frases grabadas. Todo se sintetiza aquí (no hay samples).
 *
 * Cada sílaba es un pulso de voz (diente de sierra + una octava abajo, con
 * vibrato) que pasa por dos filtros de formante de una vocal al azar y cae de
 * tono, con un golpecito de ruido de consonante al inicio. La frase termina
 * subiendo si es pregunta y bajando si no.
 *
 * Funciona sobre cualquier BaseAudioContext, así que también se puede
 * renderizar sin conexión (OfflineAudioContext) para escucharla.
 */

/** Formantes F1/F2 (Hz) de las vocales, con algo de carácter caricaturesco. */
const VOWELS: [number, number][] = [
  [800, 1250], // a
  [500, 1900], // e
  [320, 2300], // i
  [520, 950], // o
  [350, 800], // u
];

/** Tono base del caballo: medio-grave, un poco tonto. */
const BASE_HZ = 165;

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
const noiseBuffer = (ctx: BaseAudioContext): AudioBuffer => {
  let buf = noiseCache.get(ctx);
  if (!buf) {
    buf = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.05), ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, buf);
  }
  return buf;
};

/** Sílabas que "dice" una frase: más larga, más murmullo, sin hacerse pesada. */
export const syllablesFor = (text: string): number =>
  Math.max(3, Math.min(11, Math.round(text.replace(/\s+/g, '').length / 6)));

/**
 * Programa el balbuceo de una frase a partir de `at` y devuelve cuánto dura (s).
 */
export function speakGibberish(ctx: BaseAudioContext, out: AudioNode, text: string, at = ctx.currentTime): number {
  const n = syllablesFor(text);
  const question = /[?¿]\s*$/.test(text.trim());
  const excited = /[!¡]/.test(text);
  // Cada frase con su propio "ánimo": un poco más aguda si exclama.
  const base = BASE_HZ * (excited ? 1.12 : 1) * (0.94 + Math.random() * 0.12);

  const bus = ctx.createGain();
  bus.gain.value = 1;
  // Quitar graves que embarran y un toque de "radio" para que sea simpático.
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 110;
  bus.connect(hp);
  hp.connect(out);

  let t = at;
  for (let i = 0; i < n; i++) {
    const last = i === n - 1;
    const dur = (last ? 0.13 : 0.075) + Math.random() * 0.035;
    // Contorno: oscila al azar y al final sube (pregunta) o cae (afirmación).
    let pitch = base * Math.pow(2, ((Math.random() * 2 - 1) * 4) / 12);
    if (last) pitch *= question ? 1.3 : 0.82;
    syllable(ctx, bus, t, dur, pitch, VOWELS[Math.floor(Math.random() * VOWELS.length)], last && question);
    t += dur + 0.018 + Math.random() * 0.03;
  }
  return t - at;
}

function syllable(
  ctx: BaseAudioContext,
  out: AudioNode,
  t: number,
  dur: number,
  pitch: number,
  [f1, f2]: [number, number],
  rise: boolean
): void {
  const end = t + dur;

  // Fuente de voz: sierra + octava abajo (cuerpo) con vibrato rápido.
  const env = ctx.createGain();
  env.gain.value = 0;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(1, t + 0.012);
  env.gain.setValueAtTime(1, end - 0.03);
  env.gain.exponentialRampToValueAtTime(0.0001, end);

  const vib = ctx.createOscillator();
  vib.frequency.value = 7 + Math.random() * 3;
  const vibAmt = ctx.createGain();
  vibAmt.gain.value = 18; // cents
  vib.connect(vibAmt);

  const oscs: OscillatorNode[] = [];
  for (const [mult, type, level] of [[1, 'sawtooth', 0.5], [0.5, 'square', 0.22]] as const) {
    const o = ctx.createOscillator();
    o.type = type;
    // Cada sílaba cae un poco de tono (o sube si cierra una pregunta).
    o.frequency.setValueAtTime(pitch * mult * (rise ? 0.9 : 1.08), t);
    o.frequency.exponentialRampToValueAtTime(pitch * mult * (rise ? 1.15 : 0.9), end);
    vibAmt.connect(o.detune);
    const g = ctx.createGain();
    g.gain.value = level;
    o.connect(g);
    g.connect(env);
    oscs.push(o);
  }

  // Formantes: dos pasabanda en paralelo dan la "vocal".
  const mix = ctx.createGain();
  for (const [freq, q, level] of [[f1, 6, 1], [f2, 9, 0.55]] as const) {
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = freq * (0.95 + Math.random() * 0.1);
    bp.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = level * 2.4;
    env.connect(bp);
    bp.connect(g);
    g.connect(mix);
  }
  mix.connect(out);

  // Consonante: un golpecito de ruido filtrado al empezar ("b", "t", "k"...).
  if (Math.random() < 0.7) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1800 + Math.random() * 2500;
    bp.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
    src.connect(bp);
    bp.connect(g);
    g.connect(out);
    src.start(t);
    src.stop(t + 0.03);
  }

  vib.start(t);
  vib.stop(end + 0.01);
  for (const o of oscs) {
    o.start(t);
    o.stop(end + 0.01);
  }
}

