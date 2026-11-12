/**
 * Promedia los pesos de varias cadenas de entrenamiento y los valida contra los
 * pesos de partida con semillas nuevas. Solo si ganan, escribe weights.ts.
 *
 *   npx vite-node scripts/ai/combine.ts -- <parejas> <dificultad> <cadena1.json> [cadena2.json ...] [--write]
 */

import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { computeDecision } from '../../src/ai/ai-player';
import { DEFAULT_WEIGHTS, WEIGHTS, EvalWeights } from '../../src/ai/engine/evaluate';
import { Difficulty } from '../../src/ai/types';
import { playMatch } from './arena-lib';
import { TUNABLE, clampWeights } from './tuning';

async function main() {
  const raw = process.argv.slice(2).filter(a => a !== '--');
  const write = raw.includes('--write');
  // --vs-current: validar contra los pesos entrenados actuales (rondas sucesivas).
  const vsCurrent = raw.includes('--vs-current');
  const args = raw.filter(a => a !== '--write' && a !== '--vs-current');
  const baseline: EvalWeights = vsCurrent ? WEIGHTS : DEFAULT_WEIGHTS;
  const pairs = Number(args[0]);
  const difficulty = args[1] as Difficulty;
  const files = args.slice(2);

  const chains: EvalWeights[] = files.map(f => ({ ...DEFAULT_WEIGHTS, ...JSON.parse(fs.readFileSync(f, 'utf8')) }));
  const avg: EvalWeights = { ...DEFAULT_WEIGHTS };
  for (const key of Object.keys(TUNABLE) as (keyof EvalWeights)[]) {
    avg[key] = chains.reduce((s, w) => s + w[key], 0) / chains.length;
  }
  const trained = clampWeights(avg);
  console.log('Pesos promediados:', JSON.stringify(trained));

  const agent = (w: EvalWeights) => (gs: Parameters<typeof computeDecision>[0]) => computeDecision(gs, difficulty, { weights: w });
  const res = await playMatch(agent(trained), agent(baseline), pairs, vsCurrent ? 246813 : 987654);
  const score = (res.x + res.draws / 2) / res.games;
  console.log(JSON.stringify({ difficulty, entrenados: res.x, iniciales: res.y, tablas: res.draws, partidas: res.games, score: +score.toFixed(3) }));

  if (write) {
    const rounded = Object.fromEntries(
      Object.keys(TUNABLE).map(k => [k, +trained[k as keyof EvalWeights].toFixed(k.match(/pst|threat|restore|NoWild/) ? 3 : 1)])
    );
    const dir = path.dirname(fileURLToPath(import.meta.url));
    const target = path.join(dir, '../../src/ai/engine/weights.ts');
    const body = `/**
 * Pesos de evaluación ajustados con self-play (scripts/ai/train.ts, SPSA).
 * Lo genera scripts/ai/combine.ts: no editar a mano.
 *
 * Validación (${difficulty}, ${res.games} partidas por parejas contra los pesos
 * ${vsCurrent ? 'de la ronda anterior' : 'iniciales'}): ${res.x} victorias, ${res.y} derrotas, ${res.draws} tablas.
 */

import type { EvalWeights } from './evaluate';

export const TRAINED_WEIGHTS: Partial<EvalWeights> = ${JSON.stringify(rounded, null, 2).replace(/"(\w+)":/g, '$1:')};
`;
    fs.writeFileSync(target, body);
    console.log('Escrito', target);
  }
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
