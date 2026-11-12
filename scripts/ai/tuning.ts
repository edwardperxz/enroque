/** Pesos entrenables y sus límites (compartido por train.ts y combine.ts). */

import type { EvalWeights } from '../../src/ai/engine/evaluate';

/** Pesos que se entrenan y su escala (cuánto es "una unidad" de cambio). */
export const TUNABLE: Partial<Record<keyof EvalWeights, number>> = {
  knight: 30,
  bishop: 30,
  rook: 50,
  queen: 80,
  wild: 80,
  pst: 0.25,
  mobility: 1.5,
  kingZone: 6,
  kingZoneNoWild: 0.4,
  shield: 6,
  threatMax: 0.15,
  threatRest: 0.12,
  passed: 6,
  bishopPair: 15,
  restore: 0.05,
  tempo: 60,
};

export const KEYS = Object.keys(TUNABLE) as (keyof EvalWeights)[];

export function clampWeights(w: EvalWeights): EvalWeights {
  const out = { ...w };
  for (const k of KEYS) out[k] = Math.max(0, out[k]);
  out.kingZoneNoWild = Math.max(1, out.kingZoneNoWild);
  out.threatMax = Math.min(1, out.threatMax);
  out.threatRest = Math.min(1, out.threatRest);
  return out;
}

