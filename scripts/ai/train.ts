/**
 * Entrenamiento de los pesos de evaluación por self-play (SPSA).
 *
 *   npx vite-node scripts/ai/train.ts -- <cadena> <iteraciones> <parejas> <salida.json> [inicio.json]
 *
 * En cada iteración se perturban TODOS los pesos a la vez en direcciones
 * aleatorias (θ+ y θ-), se enfrentan en partidas reales por parejas (mismo mazo,
 * colores invertidos) y se mueve θ hacia el que ganó. Varias cadenas en
 * paralelo se combinan después con combine.ts.
 */

import * as fs from 'fs';
import { computeDecision } from '../../src/ai/ai-player';
import { DEFAULT_WEIGHTS, EvalWeights } from '../../src/ai/engine/evaluate';
import { PROFILES } from '../../src/ai/engine/profiles';
import { Agent, playMatch, mulberry32 } from './arena-lib';
import { TUNABLE, KEYS, clampWeights } from './tuning';

function agentWith(w: EvalWeights): Agent {
  // Perfil "difícil": suficiente profundidad para que los pesos importen y rápido.
  return (gs) => computeDecision(gs, 'hard', { weights: w, profile: PROFILES.hard });
}

async function main() {
  const args = process.argv.slice(2).filter(a => a !== '--');
  const chain = Number(args[0] ?? 0);
  const iterations = Number(args[1] ?? 100);
  const pairs = Number(args[2] ?? 16);
  const outFile = args[3] ?? `train-${chain}.json`;
  const start: EvalWeights = args[4] ? { ...DEFAULT_WEIGHTS, ...JSON.parse(fs.readFileSync(args[4], 'utf8')) } : { ...DEFAULT_WEIGHTS };

  const rng = mulberry32(1000 + chain * 7777);
  // θ en unidades normalizadas respecto al punto de partida.
  const u: Record<string, number> = Object.fromEntries(KEYS.map(k => [k, 0]));
  const toWeights = (units: Record<string, number>): EvalWeights => {
    const w = { ...start };
    for (const k of KEYS) w[k] = start[k] + units[k] * TUNABLE[k]!;
    return clampWeights(w);
  };

  const a = 6;
  const A = iterations * 0.1;
  for (let k = 0; k < iterations; k++) {
    const ck = 1 / Math.pow(k + 1, 0.101);
    const ak = a / Math.pow(k + 1 + A, 0.602);
    const delta: Record<string, number> = Object.fromEntries(KEYS.map(key => [key, rng() < 0.5 ? -1 : 1]));
    const plus: Record<string, number> = {};
    const minus: Record<string, number> = {};
    for (const key of KEYS) {
      plus[key] = u[key] + ck * delta[key];
      minus[key] = u[key] - ck * delta[key];
    }
    const seed = 100000 * (chain + 1) + k * 131;
    const res = await playMatch(agentWith(toWeights(plus)), agentWith(toWeights(minus)), pairs, seed);
    const diff = (res.x - res.y) / res.games; // ∈ [-1, 1]
    for (const key of KEYS) {
      u[key] = Math.max(-4, Math.min(4, u[key] + ak * diff / (2 * ck) * delta[key]));
    }
    if (k % 10 === 0 || k === iterations - 1) {
      const w = toWeights(u);
      console.log(`[cadena ${chain}] it=${k} diff=${diff.toFixed(2)} turnos=${res.avgTurns.toFixed(1)} ` +
        KEYS.map(key => `${key}=${+w[key].toFixed(3)}`).join(' '));
      fs.writeFileSync(outFile, JSON.stringify(w, null, 2));
    }
  }
  console.log(`[cadena ${chain}] FIN`);
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
