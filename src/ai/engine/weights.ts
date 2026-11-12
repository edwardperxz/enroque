/**
 * Pesos de evaluación ajustados con self-play (scripts/ai/train.ts, SPSA).
 * Lo genera scripts/ai/combine.ts: no editar a mano.
 *
 * Validación (hard, 200 partidas por parejas contra los pesos
 * iniciales): 126 victorias, 74 derrotas, 0 tablas.
 */

import type { EvalWeights } from './evaluate';

export const TRAINED_WEIGHTS: Partial<EvalWeights> = {
  knight: 321.9,
  bishop: 338,
  rook: 456.4,
  queen: 911.6,
  wild: 545.5,
  pst: 0.803,
  mobility: 5.2,
  kingZone: 18.5,
  kingZoneNoWild: 1.66,
  shield: 13.5,
  threatMax: 0.703,
  threatRest: 0.289,
  passed: 12.5,
  bishopPair: 28.3,
  restore: 0.104,
  tempo: 196.2
};
