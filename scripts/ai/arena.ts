/**
 * Enfrenta dos IAs con las reglas reales.
 *
 *   npx vite-node scripts/ai/arena.ts -- <agenteX> <agenteY> [parejas] [semilla]
 *
 * Agentes: easy | medium | hard | expert | random | legacy-<dificultad> (IA
 * neuronal anterior, la que usaba la UI) | minimax-<dificultad> (estrategias
 * minimax antiguas).
 */

import { GameState } from '../../src/core/game-state';
import { MoveValidator } from '../../src/chess/move-validator';
import { computeDecision } from '../../src/ai/ai-player';
import { Difficulty, AIDecision } from '../../src/ai/types';
import { PROFILES } from '../../src/ai/engine/profiles';
import type { SearchProfile } from '../../src/ai/engine/search';
import { Agent, playMatch } from './arena-lib';

function randomAgent(gs: GameState): AIDecision {
  if (gs.phase === 'king-captured') return { moves: [], shouldRescueKing: true };
  // Jugadas al azar, una a una, sobre una copia simulada por el motor real.
  const validator = new MoveValidator();
  const pieces = [...gs.board.pieces.values()].filter(p => p.color === gs.currentPlayer && p.position);
  const all: { from: string; to: string; pieceType: string }[] = [];
  for (const p of pieces) {
    for (const to of validator.getValidMoves(gs.board, p, p.position!, gs.enPassant)) {
      all.push({ from: `${p.position!.file}${p.position!.rank}`, to: `${to.file}${to.rank}`, pieceType: p.type });
    }
  }
  if (all.length === 0) return { moves: [], shouldRescueKing: false };
  return { moves: [all[Math.floor(Math.random() * all.length)]], shouldRescueKing: false };
}

export async function makeAgent(name: string): Promise<Agent> {
  if (name === 'random') return randomAgent;
  if (name.startsWith('legacy-')) {
    const { NeuralAIPlayer } = await import('../../src/ai/neural/neural-ai-player');
    const player = new NeuralAIPlayer(name.slice(7) as Difficulty);
    return (gs) => player.selectMove(gs);
  }
  if (name.startsWith('minimax-')) {
    const diff = name.slice(8);
    const mod = await import(`../../src/ai/strategy/${diff}-strategy.ts`);
    const fn = mod[`${diff}Strategy`];
    return (gs) => (gs.phase === 'king-captured' ? { moves: [], shouldRescueKing: true } : fn(gs));
  }
  // "expert:ownBeam=20,replyBeam=8" = perfil experto con cambios (para experimentar).
  const [base, overrides] = name.split(':');
  const diff = base as Difficulty;
  if (overrides) {
    const profile = { ...PROFILES[diff] } as unknown as Record<string, number | boolean>;
    for (const kv of overrides.split(',')) {
      const [k, v] = kv.split('=');
      profile[k] = v === 'true' ? true : v === 'false' ? false : Number(v);
    }
    return (gs) => computeDecision(gs, diff, { profile: profile as unknown as SearchProfile });
  }
  return (gs) => computeDecision(gs, diff);
}

async function main() {
  const args = process.argv.slice(2).filter(a => a !== '--');
  const [xName, yName] = args;
  const pairs = Number(args[2] ?? 10);
  const seed = Number(args[3] ?? 1);
  const t0 = Date.now();
  const res = await playMatch(await makeAgent(xName), await makeAgent(yName), pairs, seed);
  const secs = (Date.now() - t0) / 1000;
  const score = (res.x + res.draws / 2) / res.games;
  console.log(JSON.stringify({ x: xName, y: yName, ...res, score: +score.toFixed(3), secs }));
}

main().catch(e => {
  console.error(e);
  process.exit(1);
});
