/**
 * Voz del caballo del tutorial: un "idioma de madera". No imita vocales ni
 * palabras: el caballo es una pieza tallada, así que "habla" con toquecitos
 * tonales de madera (entre kalimba y bloque de madera) que siguen el ritmo de
 * la frase como si fuera una melodía con entonación.
 *
 * - Cada palabra del texto es un grupo de 1–3 toques; entre palabras hay una
 *   pausa corta, así suena a "frase" y no a ruido continuo.
 * - Las notas salen de una escala pentatónica alrededor de un tono que va
 *   bajando poco a poco (declinación natural de una frase).
 * - Final: sube con un deslizamiento si es pregunta; baja y se apaga si no.
 * - Exclamación: más agudo y cierra con un trino rápido (un "relinchito").
 *
 * Todo sintetizado (FM simple), sin samples. Funciona sobre cualquier
 * BaseAudioContext, así que también se puede renderizar sin conexión.
 */

/** Pentatónica mayor en semitonos: siempre suena amable y "cantarina". */
const SCALE = [0, 2, 4, 7, 9, 12, 14];

/** Tono de referencia del caballo (Hz). */
const ROOT_HZ = 392; // Sol

const semis = (hz: number, s: number) => hz * Math.pow(2, s / 12);

/** Toques totales de una frase: crece con el texto sin hacerse pesada. */
export const syllablesFor = (text: string): number =>
  Math.max(3, Math.min(14, Math.round(text.replace(/\s+/g, '').length / 5)));

/**
 * Programa la "frase" a partir de `at` y devuelve cuánto dura (s).
 */
export function speakGibberish(ctx: BaseAudioContext, out: AudioNode, text: string, at = ctx.currentTime): number {
  const clean = text.trim();
  const question = /[?¿]\s*$/.test(clean);
  const excited = /[!¡]/.test(clean);
  const total = syllablesFor(clean);

  // Reparte los toques entre "palabras" (grupos), según las palabras reales.
  const words = Math.max(1, Math.min(total, clean.split(/\s+/).filter(Boolean).length));
  const groups: number[] = Array.from({ length: Math.min(words, Math.ceil(total / 1.6)) }, () => 1);
  for (let left = total - groups.length; left > 0; left--) {
    const i = Math.floor(Math.random() * groups.length);
    if (groups[i] < 3) groups[i]++;
  }

  const root = ROOT_HZ * (excited ? 1.12 : 1) * (0.97 + Math.random() * 0.06);

  const bus = ctx.createGain();
  bus.gain.value = 0.9;
  // Un poco de "caja" de madera: realce suave en medios.
  const body = ctx.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = 900;
  body.Q.value = 1.1;
  body.gain.value = 4;
  bus.connect(body);
  body.connect(out);

  let t = at;
  let step = 2 + Math.floor(Math.random() * 3); // posición en la escala
  const count = groups.reduce((a, b) => a + b, 0);
  let k = 0;

  groups.forEach((size, gi) => {
    const lastGroup = gi === groups.length - 1;
    for (let j = 0; j < size; j++) {
      k++;
      const last = lastGroup && j === size - 1;
      // Caminata melódica: pasos pequeños, con declinación hacia el final.
      step = Math.max(0, Math.min(SCALE.length - 1, step + [-1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 6)]));
      const decline = -2.5 * (k / count);
      let hz = semis(root, SCALE[step] - 5 + decline);
      let glide = 0;
      let dur = 0.09 + Math.random() * 0.03;
      if (j === 0) dur += 0.02; // acento al empezar cada palabra
      if (last) {
        dur = 0.2;
        if (question) { glide = 5; }
        else { hz = semis(root, -5 + decline - 2); glide = -2; }
      }
      tap(ctx, bus, t, dur, hz, glide, j === 0 ? 1 : 0.75);
      t += dur * 0.8;
    }
    t += 0.07 + Math.random() * 0.05; // respiro entre palabras
  });

  if (excited) {
    // Relinchito: trino rápido de toques agudos que bajan.
    for (let i = 0; i < 5; i++) {
      tap(ctx, bus, t, 0.05, semis(root, 12 - i * 1.5), 0, 0.5 - i * 0.06);
      t += 0.035;
    }
    t += 0.05;
  }

  return t - at;
}

/**
 * Un toque de madera tonal: portadora seno + modulador FM que decae muy
 * rápido (ataque "percutido" de madera) y un clic de impacto.
 */
function tap(
  ctx: BaseAudioContext,
  out: AudioNode,
  t: number,
  dur: number,
  hz: number,
  glideSemis: number,
  level: number
): void {
  const end = t + dur + 0.12; // cola de resonancia

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t);
  env.gain.exponentialRampToValueAtTime(0.45 * level, t + 0.004);
  env.gain.exponentialRampToValueAtTime(0.12 * level, t + dur * 0.6);
  env.gain.exponentialRampToValueAtTime(0.0001, end);
  env.connect(out);

  const car = ctx.createOscillator();
  car.type = 'sine';
  car.frequency.setValueAtTime(hz, t);
  if (glideSemis) car.frequency.exponentialRampToValueAtTime(semis(hz, glideSemis), t + dur);

  // Modulador inarmónico (≈ madera) cuyo índice cae en milisegundos.
  const mod = ctx.createOscillator();
  mod.type = 'sine';
  mod.frequency.setValueAtTime(hz * 3.5, t);
  if (glideSemis) mod.frequency.exponentialRampToValueAtTime(semis(hz, glideSemis) * 3.5, t + dur);
  const idx = ctx.createGain();
  idx.gain.setValueAtTime(hz * 2.2, t);
  idx.gain.exponentialRampToValueAtTime(hz * 0.05, t + 0.05);
  mod.connect(idx);
  idx.connect(car.frequency);

  // Un segundo parcial suave una octava arriba: brillo de kalimba.
  const over = ctx.createOscillator();
  over.type = 'triangle';
  over.frequency.setValueAtTime(hz * 2, t);
  if (glideSemis) over.frequency.exponentialRampToValueAtTime(semis(hz, glideSemis) * 2, t + dur);
  const overG = ctx.createGain();
  overG.gain.setValueAtTime(0.18, t);
  overG.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.7);

  car.connect(env);
  over.connect(overG);
  overG.connect(env);

  // Clic de impacto: un instante de cuadrada muy aguda y filtrada.
  const click = ctx.createOscillator();
  click.type = 'square';
  click.frequency.value = hz * 6;
  const clickG = ctx.createGain();
  clickG.gain.setValueAtTime(0.06 * level, t);
  clickG.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
  click.connect(clickG);
  clickG.connect(out);

  for (const o of [car, mod, over]) { o.start(t); o.stop(end + 0.01); }
  click.start(t);
  click.stop(t + 0.02);
}
