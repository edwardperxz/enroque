/** Mide el tiempo por turno de cada dificultad en partidas reales (expert vs expert). */
import { GameState } from '../../src/core/game-state';
import { computeDecision } from '../../src/ai/ai-player';
import { Difficulty } from '../../src/ai/types';
import { playGame } from './arena-lib';

async function main() {
  for (const diff of ['easy', 'medium', 'hard', 'expert'] as Difficulty[]) {
    const times: number[] = [];
    const agent = (gs: GameState) => {
      const t0 = performance.now();
      const d = computeDecision(gs, diff);
      if (gs.phase === 'playing') times.push(performance.now() - t0);
      return d;
    };
    for (let i = 0; i < 6; i++) await playGame(agent, agent, 500 + i);
    times.sort((a, b) => a - b);
    const avg = times.reduce((a, x) => a + x, 0) / times.length;
    console.log(`${diff}: turnos=${times.length} media=${avg.toFixed(0)}ms p95=${times[Math.floor(times.length * 0.95)].toFixed(0)}ms max=${times[times.length - 1].toFixed(0)}ms`);
  }
}
main();
