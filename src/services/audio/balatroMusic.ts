/**
 * Banda sonora de ENROQUE: lounge psicodélico de mesa de cartas, en la onda de
 * Balatro (material original). Todo sintetizado, sin archivos:
 *
 *   - Órgano con "tape warble": la afinación se bambolea como cinta gastada.
 *   - Lead de sinte desafinado que se desliza entre notas (portamento) y abre
 *     un vibrato ancho al sostener: la firma del género.
 *   - Bajo caminante o pulsante, arpegios, batería suave y reverb corta.
 *
 * Cuatro temas, cada uno con su tonalidad, tempo y carácter:
 *   main     "Mesa del Enroque"   re menor, 98 BPM con swing (menús y resto)
 *   game     "Duelo en la mesa"   mi menor, 116 BPM, más empuje (online)
 *   ai       "La máquina"         la menor, 104 BPM recto, arpegio continuo
 *   ranking  "Salón de campeones" fa mayor, 86 BPM, jazz con vibráfono
 */

export type TrackId = 'main' | 'game' | 'ai' | 'ranking';

/** [corchea 0..7, midi, duración en corcheas] */
type Note = [number, number, number];
type Section = 'intro' | 'a' | 'b' | 'breath';
type Lead = 'warble' | 'square' | 'bell';

interface Chord {
  bass: number;
  pad: number[];
}

interface TrackDef {
  bpm: number;
  /** 0.5 = recto. */
  swing: number;
  volume: number;
  chords: Chord[];
  /** [corchea, semitonos sobre la raíz (-1 = nota de paso al siguiente acorde), duración] */
  bass: Note[];
  themeA: Note[][];
  themeB: Note[][];
  lead: Lead;
  /** Índices dentro del pad para el arpegio de semicorcheas. */
  arp: number[];
  /** En qué secciones suena el arpegio. */
  arpIn: Section[];
  kick: number[];
  rim: number[];
  hat: 'eighths' | 'sixteenths' | 'offbeat';
  /** Forma en compases; tras la primera vuelta se repite desde `loopFrom`. */
  form: Section[];
  loopFrom: number;
  /** Profundidad del bamboleo de cinta (cents). */
  wobble: number;
}

const rep = (s: Section, n: number): Section[] => Array(n).fill(s);

const TRACKS: Record<TrackId, TrackDef> = {
  main: {
    bpm: 98,
    swing: 0.6,
    volume: 0.4,
    chords: [
      { bass: 50, pad: [65, 69, 72, 76] }, // Dm9
      { bass: 46, pad: [62, 65, 69, 74] }, // B♭maj7
      { bass: 43, pad: [58, 62, 65, 69] }, // Gm9
      { bass: 45, pad: [61, 64, 67, 70] }, // A7♭9
    ],
    bass: [[0, 0, 2], [3, 12, 1], [4, 7, 2], [6, 10, 1], [7, -1, 1]],
    themeA: [
      [[0, 69, 3], [3, 72, 1], [4, 74, 2], [6, 72, 1], [7, 69, 1]],
      [[0, 70, 2], [2, 69, 1], [3, 65, 1], [4, 62, 4]],
      [[0, 67, 2], [2, 70, 2], [4, 74, 3], [7, 72, 1]],
      [[0, 73, 3], [3, 76, 1], [4, 73, 2], [6, 69, 2]],
    ],
    themeB: [
      [[0, 81, 2], [2, 79, 1], [3, 77, 1], [4, 76, 2], [6, 74, 2]],
      [[0, 74, 3], [3, 77, 1], [4, 82, 3], [7, 81, 1]],
      [[0, 79, 1], [1, 77, 1], [2, 74, 2], [4, 70, 2], [6, 74, 2]],
      [[0, 76, 4], [4, 73, 2], [6, 76, 2]],
    ],
    lead: 'warble',
    arp: [0, 1, 2, 3, 2, 1, 3, 1],
    arpIn: ['breath'],
    kick: [0, 4, 7],
    rim: [2, 6],
    hat: 'eighths',
    form: [...rep('intro', 4), ...rep('a', 8), ...rep('b', 4), ...rep('a', 4), ...rep('breath', 4)],
    loopFrom: 4,
    wobble: 16,
  },
  game: {
    bpm: 116,
    swing: 0.55,
    volume: 0.34,
    chords: [
      { bass: 40, pad: [66, 67, 71, 74] }, // Em9
      { bass: 36, pad: [64, 67, 71, 76] }, // Cmaj7
      { bass: 45, pad: [64, 67, 71, 72] }, // Am9
      { bass: 47, pad: [63, 66, 69, 71] }, // B7
    ],
    bass: [[0, 0, 1], [1, 12, 1], [2, 0, 1], [3, 12, 1], [4, 0, 1], [5, 12, 1], [6, 7, 1], [7, 10, 1]],
    themeA: [
      [[0, 71, 2], [2, 74, 1], [3, 76, 1], [4, 79, 2], [6, 78, 1], [7, 76, 1]],
      [[0, 76, 3], [3, 72, 1], [4, 71, 2], [6, 67, 2]],
      [[0, 69, 2], [2, 72, 1], [3, 76, 1], [4, 77, 1], [5, 76, 1], [6, 72, 2]],
      [[0, 75, 3], [3, 78, 1], [4, 81, 2], [6, 78, 2]],
    ],
    themeB: [
      [[0, 83, 1], [1, 81, 1], [2, 79, 2], [4, 76, 2], [6, 79, 2]],
      [[0, 79, 2], [2, 76, 2], [4, 72, 3], [7, 71, 1]],
      [[0, 72, 1], [1, 74, 1], [2, 76, 2], [4, 81, 3], [7, 79, 1]],
      [[0, 78, 2], [2, 75, 2], [4, 71, 4]],
    ],
    lead: 'warble',
    arp: [0, 2, 1, 3, 0, 2, 1, 3],
    arpIn: ['intro', 'b', 'breath'],
    kick: [0, 3, 4],
    rim: [2, 6],
    hat: 'eighths',
    form: [...rep('intro', 4), ...rep('a', 8), ...rep('breath', 4), ...rep('b', 8)],
    loopFrom: 4,
    wobble: 12,
  },
  ai: {
    bpm: 104,
    swing: 0.5,
    volume: 0.34,
    chords: [
      { bass: 45, pad: [64, 67, 71, 72] }, // Am9
      { bass: 41, pad: [64, 65, 69, 72] }, // Fmaj7
      { bass: 46, pad: [62, 65, 69, 70] }, // B♭maj7
      { bass: 40, pad: [62, 65, 68, 71] }, // E7♭9
    ],
    bass: [[0, 0, 1], [1, 0, 1], [2, 7, 1], [3, 0, 1], [4, 12, 1], [5, 0, 1], [6, 7, 1], [7, 10, 1]],
    themeA: [
      [[0, 76, 2], [2, 74, 1], [3, 72, 1], [4, 71, 2], [6, 69, 2]],
      [[0, 72, 3], [3, 76, 1], [4, 77, 4]],
      [[0, 74, 2], [2, 77, 2], [4, 81, 2], [6, 79, 1], [7, 77, 1]],
      [[0, 76, 4], [4, 80, 2], [6, 83, 2]],
    ],
    themeB: [
      [[0, 81, 1], [1, 83, 1], [2, 84, 2], [4, 83, 2], [6, 81, 2]],
      [[0, 79, 2], [2, 77, 2], [4, 76, 4]],
      [[0, 77, 1], [1, 76, 1], [2, 74, 1], [3, 77, 1], [4, 82, 3], [7, 81, 1]],
      [[0, 80, 3], [3, 76, 1], [4, 74, 2], [6, 71, 2]],
    ],
    lead: 'square',
    arp: [0, 1, 2, 3, 1, 2, 3, 2],
    arpIn: ['intro', 'a', 'b', 'breath'],
    kick: [0, 4, 7],
    rim: [2, 6],
    hat: 'sixteenths',
    form: [...rep('intro', 4), ...rep('a', 8), ...rep('b', 4), ...rep('breath', 4), ...rep('b', 4)],
    loopFrom: 4,
    wobble: 9,
  },
  ranking: {
    bpm: 86,
    swing: 0.64,
    volume: 0.4,
    chords: [
      { bass: 41, pad: [64, 67, 69, 72] }, // Fmaj9
      { bass: 38, pad: [65, 69, 72, 76] }, // Dm9
      { bass: 43, pad: [65, 69, 70, 74] }, // Gm9
      { bass: 36, pad: [64, 69, 70, 74] }, // C13
    ],
    bass: [[0, 0, 2], [2, 4, 2], [4, 7, 2], [6, -1, 2]],
    themeA: [
      [[0, 72, 2], [2, 76, 1], [3, 77, 1], [4, 79, 3], [7, 77, 1]],
      [[0, 76, 2], [2, 74, 2], [4, 69, 3], [7, 72, 1]],
      [[0, 74, 2], [2, 77, 1], [3, 81, 1], [4, 79, 2], [6, 77, 2]],
      [[0, 76, 3], [3, 74, 1], [4, 72, 4]],
    ],
    themeB: [
      [[0, 84, 3], [3, 81, 1], [4, 79, 2], [6, 77, 2]],
      [[0, 77, 2], [2, 81, 2], [4, 84, 2], [6, 86, 2]],
      [[0, 82, 3], [3, 81, 1], [4, 79, 2], [6, 74, 2]],
      [[0, 76, 2], [2, 79, 2], [4, 77, 4]],
    ],
    lead: 'bell',
    arp: [0, 1, 2, 3, 2, 1, 0, 1],
    arpIn: ['breath'],
    kick: [0, 5],
    rim: [2, 6],
    hat: 'offbeat',
    form: [...rep('intro', 4), ...rep('a', 8), ...rep('b', 4), ...rep('breath', 4), ...rep('a', 4)],
    loopFrom: 4,
    wobble: 14,
  },
};

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

// ── Grafo ─────────────────────────────────────────────────────

interface Graph {
  ctx: BaseAudioContext;
  def: TrackDef;
  beat: number;
  bar: number;
  bus: GainNode;
  warble: AudioNode;
  dry: AudioNode;
  wet: AudioNode;
  noise: AudioBuffer;
  /** Última nota del lead (para el portamento). */
  lastLead: number | null;
  stop: () => void;
}

function createGraph(ctx: BaseAudioContext, out: AudioNode, def: TrackDef, volume: number): Graph {
  const bus = ctx.createGain();
  bus.gain.value = volume;

  // Color de cinta: graves cálidos, agudos suaves y una saturación leve.
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 6800;
  tone.Q.value = 0.4;
  const sat = ctx.createWaveShaper();
  const curve = new Float32Array(1024);
  for (let i = 0; i < curve.length; i++) {
    const x = (i / (curve.length - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * 1.7) / Math.tanh(1.7);
  }
  sat.curve = curve;

  const dry = ctx.createGain();
  const wet = ctx.createGain();
  wet.gain.value = 0.3;
  const verb = ctx.createConvolver();
  verb.buffer = impulse(ctx, 2.4);

  dry.connect(sat);
  wet.connect(verb);
  verb.connect(sat);
  sat.connect(tone);
  tone.connect(bus);
  bus.connect(out);

  // Bamboleo de cinta: un LFO lento (wow) y otro rápido y sutil (flutter).
  const wow = ctx.createOscillator();
  wow.frequency.value = 0.31;
  const wowAmt = ctx.createGain();
  wowAmt.gain.value = def.wobble;
  const flutter = ctx.createOscillator();
  flutter.frequency.value = 5.1;
  const flutterAmt = ctx.createGain();
  flutterAmt.gain.value = 3;
  const warble = ctx.createGain();
  wow.connect(wowAmt);
  wowAmt.connect(warble);
  flutter.connect(flutterAmt);
  flutterAmt.connect(warble);
  wow.start();
  flutter.start();

  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  const beat = 60 / def.bpm;
  return {
    ctx,
    def,
    beat,
    bar: beat * 4,
    bus,
    warble,
    dry,
    wet,
    noise,
    lastLead: null,
    stop: () => {
      try {
        wow.stop();
        flutter.stop();
      } catch {
        /* ya parados */
      }
    },
  };
}

/** Tiempo (s, desde el inicio del compás) de la corchea n con swing. */
const eighth = (g: Graph, n: number) => Math.floor(n / 2) * g.beat + (n % 2 ? g.beat * g.def.swing : 0);

const sectionOf = (def: TrackDef, bar: number): Section => {
  const len = def.form.length;
  if (bar < len) return def.form[bar];
  const loopLen = len - def.loopFrom;
  return def.form[def.loopFrom + ((bar - len) % loopLen)];
};

/** Programa el compás `bar` empezando en `t`. */
function scheduleBar(g: Graph, bar: number, t: number): void {
  const { def } = g;
  const section = sectionOf(def, bar);
  const ci = bar % def.chords.length;
  const chord = def.chords[ci];
  const BAR = g.bar;

  pad(g, chord.pad, t, BAR, section === 'breath' ? 0.75 : section === 'intro' ? 0.9 : 1);

  // Bajo
  if (section === 'breath') {
    bass(g, chord.bass, t, BAR * 0.9);
  } else {
    const next = def.chords[(ci + 1) % def.chords.length].bass;
    for (const [n, semis, len] of def.bass) {
      const midi = semis === -1 ? next + (next > chord.bass ? -1 : 1) : chord.bass + semis;
      bass(g, midi, t + eighth(g, n), eighth(g, n + len) - eighth(g, n) - 0.03);
    }
  }

  // Arpegio en semicorcheas
  if (def.arpIn.includes(section)) {
    const sixteenth = g.beat / 4;
    const level = section === 'breath' ? 0.8 : 0.5;
    for (let i = 0; i < 16; i++) {
      const pairSwing = i % 2 ? sixteenth * (def.swing - 0.5) * 2 : 0;
      const n = chord.pad[def.arp[i % def.arp.length]] + 12;
      arpNote(g, n, t + i * sixteenth + pairSwing, sixteenth * 0.9, level * (i % 4 === 0 ? 1 : 0.7));
    }
  }

  // Melodía
  const theme = section === 'a' ? def.themeA : section === 'b' ? def.themeB : section === 'breath' ? def.themeA : null;
  if (theme) {
    const octave = section === 'breath' ? 12 : 0;
    const level = section === 'breath' ? 0.5 : 1;
    for (const [n, midi, len] of theme[bar % theme.length]) {
      const dur = Math.max(0.12, eighth(g, n + len) - eighth(g, n));
      lead(g, midi + octave, t + eighth(g, n), dur, level);
    }
  } else {
    g.lastLead = null;
  }

  // Batería
  const drums = section !== 'intro' || bar % def.form.length === 3;
  if (drums) {
    if (def.hat === 'sixteenths') {
      for (let i = 0; i < 16; i++) hat(g, t + (i * g.beat) / 4, i % 2 ? 0.4 : 0.22);
    } else {
      for (let n = 0; n < 8; n++) {
        if (def.hat === 'offbeat' && n % 2 === 0) continue;
        hat(g, t + eighth(g, n), n % 2 ? 0.55 : 0.3);
      }
    }
  }
  if (section === 'a' || section === 'b') {
    for (const n of def.kick) kick(g, t + eighth(g, n), n === 7 ? 0.6 : 1);
    for (const n of def.rim) rim(g, t + eighth(g, n));
  }
}

// ── Instrumentos ──────────────────────────────────────────────

function pad(g: Graph, notes: number[], t: number, dur: number, level: number): void {
  const { ctx } = g;
  const env = ctx.createGain();
  env.gain.value = 0;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.linearRampToValueAtTime(0.042 * level, t + 0.25);
  env.gain.linearRampToValueAtTime(0.032 * level, t + dur * 0.6);
  env.gain.linearRampToValueAtTime(0.0001, t + dur + 0.08);

  // Trémolo de órgano rotativo
  const trem = ctx.createOscillator();
  trem.frequency.value = 5.5;
  const tremAmt = ctx.createGain();
  tremAmt.gain.value = 0.008 * level;
  trem.connect(tremAmt);
  tremAmt.connect(env.gain);

  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 2000;
  lp.Q.value = 0.6;

  for (const midi of notes) {
    for (const [type, detune, lvl] of [['square', -7, 0.5], ['sawtooth', 6, 0.5], ['sine', 1200, 0.35]] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = hz(midi);
      o.detune.value = detune;
      g.warble.connect(o.detune);
      const lg = ctx.createGain();
      lg.gain.value = lvl;
      o.connect(lg);
      lg.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.1);
    }
  }
  lp.connect(env);
  env.connect(g.dry);
  env.connect(g.wet);
  trem.start(t);
  trem.stop(t + dur + 0.1);
}

function bass(g: Graph, midi: number, t: number, dur: number): void {
  const { ctx } = g;
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.value = hz(midi);
  g.warble.connect(o.detune);
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.value = hz(midi);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 750;
  const env = ctx.createGain();
  env.gain.value = 0;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.34, t + 0.012);
  env.gain.exponentialRampToValueAtTime(0.2, t + 0.15);
  env.gain.setValueAtTime(0.2, t + Math.max(0.16, dur - 0.05));
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.04);
  o.connect(lp);
  sub.connect(lp);
  lp.connect(env);
  env.connect(g.dry);
  for (const x of [o, sub]) {
    x.start(t);
    x.stop(t + dur + 0.06);
  }
}

/**
 * Lead: entra deslizándose desde la nota anterior y, si la nota se sostiene,
 * abre un vibrato ancho. Tres sabores: sinte desafinado, chip cuadrado y vibráfono.
 */
function lead(g: Graph, midi: number, t: number, dur: number, level: number): void {
  const { ctx } = g;
  const target = hz(midi);
  const from = g.lastLead !== null && Math.abs(g.lastLead - midi) <= 7 ? hz(g.lastLead) : target * Math.pow(2, -0.6 / 12);
  g.lastLead = midi;

  const env = ctx.createGain();

  env.gain.value = 0;
  const out = ctx.createBiquadFilter();
  out.type = 'lowpass';

  const oscs: OscillatorNode[] = [];
  const mk = (type: OscillatorType, mul: number, detune: number, lvl: number, glide: boolean) => {
    const o = ctx.createOscillator();
    o.type = type;
    if (glide) {
      o.frequency.setValueAtTime(from * mul, t);
      o.frequency.exponentialRampToValueAtTime(target * mul, t + 0.05);
    } else {
      o.frequency.value = target * mul;
    }
    o.detune.value = detune;
    g.warble.connect(o.detune);
    const lg = ctx.createGain();
    lg.gain.value = lvl;
    o.connect(lg);
    lg.connect(out);
    oscs.push(o);
    return o;
  };

  let peak: number;
  let release: number;
  if (g.def.lead === 'bell') {
    // Vibráfono: dos parciales y trémolo de motor.
    mk('sine', 1, 0, 1, false);
    mk('sine', 4, 2, 0.18, false);
    mk('triangle', 2, -3, 0.12, false);
    out.frequency.value = 5000;
    peak = 0.16 * level;
    release = 0.9;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(peak, t + 0.006);
    env.gain.exponentialRampToValueAtTime(peak * 0.25, t + Math.min(dur, 0.6));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);
    const trem = ctx.createOscillator();
    trem.frequency.value = 4.6;
    const ta = ctx.createGain();
    ta.gain.value = peak * 0.18;
    trem.connect(ta);
    ta.connect(env.gain);
    oscs.push(trem);
  } else {
    const square = g.def.lead === 'square';
    if (square) {
      mk('square', 1, 0, 0.6, true);
      mk('square', 0.5, 4, 0.25, true);
      out.frequency.value = 2600;
      peak = 0.075 * level;
    } else {
      mk('sawtooth', 1, -11, 0.5, true);
      mk('sawtooth', 1, 11, 0.5, true);
      mk('sine', 0.5, 0, 0.5, true);
      out.frequency.value = 2000;
      out.Q.value = 1.6;
      peak = 0.07 * level;
    }
    release = 0.18;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(peak, t + 0.018);
    env.gain.setValueAtTime(peak * 0.85, t + Math.max(0.03, dur - 0.04));
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur + release);

    // Vibrato que se abre si la nota dura.
    if (dur > 0.3) {
      const vib = ctx.createOscillator();
      vib.frequency.value = square ? 6.2 : 5.4;
      const depth = ctx.createGain();
      depth.gain.value = 0;
      depth.gain.setValueAtTime(0, t);
      depth.gain.setValueAtTime(0, t + 0.15);
      depth.gain.linearRampToValueAtTime(square ? 18 : 28, t + Math.min(dur, 0.6));
      vib.connect(depth);
      for (const o of oscs) depth.connect(o.detune);
      oscs.push(vib);
    }
  }

  out.connect(env);
  env.connect(g.dry);
  env.connect(g.wet);
  for (const o of oscs) {
    o.start(t);
    o.stop(t + dur + release + 0.05);
  }
}

function arpNote(g: Graph, midi: number, t: number, dur: number, level: number): void {
  const { ctx } = g;
  const o = ctx.createOscillator();
  o.type = g.def.lead === 'square' ? 'square' : 'triangle';
  o.frequency.value = hz(midi);
  g.warble.connect(o.detune);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(3400, t);
  lp.frequency.exponentialRampToValueAtTime(900, t + dur);
  const env = ctx.createGain();
  env.gain.value = 0;
  const peak = (g.def.lead === 'square' ? 0.03 : 0.05) * level;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(peak, t + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
  o.connect(lp);
  lp.connect(env);
  env.connect(g.dry);
  env.connect(g.wet);
  o.start(t);
  o.stop(t + dur + 0.1);
}

function kick(g: Graph, t: number, level = 1): void {
  const { ctx } = g;
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(120, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
  const env = ctx.createGain();
  env.gain.value = 0;
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.8 * level, t + 0.005);
  env.gain.setTargetAtTime(0.0001, t + 0.01, 0.09);
  o.connect(env);
  env.connect(g.dry);
  o.start(t);
  o.stop(t + 0.5);
}

function noiseHit(g: Graph, t: number, len: number, type: BiquadFilterType, freq: number, q: number, level: number, wet = false): void {
  const { ctx } = g;
  const src = ctx.createBufferSource();
  src.buffer = g.noise;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const env = ctx.createGain();
  env.gain.value = 0;
  env.gain.setValueAtTime(level, t);
  env.gain.exponentialRampToValueAtTime(0.0001, t + len);
  src.connect(f);
  f.connect(env);
  env.connect(g.dry);
  if (wet) env.connect(g.wet);
  src.start(t, Math.random() * 0.8);
  src.stop(t + len + 0.02);
}

const hat = (g: Graph, t: number, level: number) => noiseHit(g, t, 0.05, 'highpass', 7000, 0.7, 0.3 * level);
const rim = (g: Graph, t: number) => noiseHit(g, t, 0.1, 'bandpass', 1900, 3, 0.48, true);

/** Respuesta al impulso sintética para la reverb (ruido que se apaga). */
function impulse(ctx: BaseAudioContext, seconds: number): AudioBuffer {
  const len = Math.round(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  return buf;
}

// ── Reproductor ───────────────────────────────────────────────

/**
 * Toca un tema en vivo: programa compases por delante del reloj (lookahead)
 * y se para con un fundido.
 */
export class TrackPlayer {
  private graph: Graph | null = null;
  private timer: number | null = null;
  private nextBar = 0;
  private nextTime = 0;
  private readonly volume: number;

  constructor(private ctx: AudioContext, private out: AudioNode, readonly id: TrackId) {
    this.volume = TRACKS[id].volume;
  }

  get playing(): boolean {
    return !!this.graph;
  }

  start(fadeIn = 1.2): void {
    if (this.graph) return;
    const g = createGraph(this.ctx, this.out, TRACKS[this.id], 0.0001);
    this.graph = g;
    g.bus.gain.setTargetAtTime(this.volume, this.ctx.currentTime, fadeIn / 3);
    this.nextBar = 0;
    this.nextTime = this.ctx.currentTime + 0.15;
    const tick = () => {
      if (!this.graph) return;
      // Dos compases por delante: aguanta pestañas en segundo plano sin cortes.
      while (this.nextTime < this.ctx.currentTime + g.bar * 2) {
        scheduleBar(g, this.nextBar, this.nextTime);
        this.nextBar++;
        this.nextTime += g.bar;
      }
    };
    tick();
    this.timer = window.setInterval(tick, 400);
  }

  stop(fade = 0.8): void {
    const g = this.graph;
    if (!g) return;
    this.graph = null;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    const now = this.ctx.currentTime;
    g.bus.gain.cancelScheduledValues(now);
    g.bus.gain.setValueAtTime(Math.max(0.0001, g.bus.gain.value), now);
    g.bus.gain.linearRampToValueAtTime(0.0001, now + fade);
    window.setTimeout(() => {
      g.stop();
      g.bus.disconnect();
    }, (fade + g.bar * 2) * 1000);
  }

  /** Baja la música un momento (voz del caballo) y la devuelve después. */
  duck(seconds: number): void {
    const g = this.graph;
    if (!g) return;
    const now = this.ctx.currentTime;
    g.bus.gain.cancelScheduledValues(now);
    g.bus.gain.setTargetAtTime(this.volume * 0.45, now, 0.06);
    g.bus.gain.setTargetAtTime(this.volume, now + seconds, 0.35);
  }
}

/** Renderiza `bars` compases de un tema sin conexión (previas, vídeos, pruebas). */
export function scheduleOffline(ctx: BaseAudioContext, out: AudioNode, id: TrackId, bars: number): number {
  const def = TRACKS[id];
  const g = createGraph(ctx, out, def, def.volume);
  for (let b = 0; b < bars; b++) scheduleBar(g, b, 0.05 + b * g.bar);
  return 0.05 + bars * g.bar;
}
