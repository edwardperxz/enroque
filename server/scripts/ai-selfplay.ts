/**
 * Autojuego para calibrar las 4 dificultades de la IA (la misma que usan los bots
 * del servidor y «Jugar contra la IA»), con las reglas reales (GameManager +
 * TurnManager: cartas, Reverse permanente, Skip, +2, Wild/escudo, mate que no acaba).
 *
 *   cd server && npm run ai:selfplay                       # tabla completa
 *   cd server && npm run ai:selfplay -- --pairs 30 --seed 7 --budget 700
 *   cd server && npm run ai:selfplay -- --only "hard,medium;easy,casual"  # duelos sueltos
 *
 * Cada duelo son `pairs` parejas de partidas con el MISMO mazo y colores
 * invertidos (reduce la varianza de las cartas). Los duelos corren en paralelo
 * en procesos hijos. `--budget` = tope de búsqueda por turno en ms (como
 * BOT_SEARCH_MS del servidor). Agentes extra:
 *   random  jugada legal al azar (usa todas las jugadas de la carta)
 *   casual  «humano casual»: come lo que vea (la pieza más valiosa), da jaque a
 *           veces, si no mueve al azar; no mira las amenazas del rival.
 */

import { spawn } from 'child_process';
import os from 'os';
import { fileURLToPath } from 'url';
import { GameState } from '../../src/core/game-state';
import { computeDecision } from '../../src/ai/ai-player';
import type { Difficulty, AIDecision, AIMove } from '../../src/ai/types';
import { PROFILES } from '../../src/ai/engine/profiles';
import type { SearchProfile } from '../../src/ai/engine/search';
import {
  fromGameState, genLegal, makeMove, moveFrom, moveTo, sqName, NAME_FROM_TYPE, inCheck, EngineState, Side,
} from '../../src/ai/engine/board';
import { playMatch, mulberry32, Agent } from '../../scripts/ai/arena-lib';

const VALUE = [0, 1, 3, 3, 5, 9, 100];

function toAIMoves(s0: EngineState, seq: number[]): AIMove[] {
  const out: AIMove[] = [];
  let s = s0;
  for (const m of seq) {
    const piece = s.b[moveFrom(m)];
    const target = s.b[moveTo(m)];
    out.push({
      from: sqName(moveFrom(m)),
      to: sqName(moveTo(m)),
      pieceType: NAME_FROM_TYPE[Math.abs(piece)],
      captured: target ? NAME_FROM_TYPE[Math.abs(target)] : undefined,
    });
    s = makeMove(s, m);
  }
  return out;
}

/** Agente sin búsqueda: `greed` = prob. de preferir la mejor captura / jaque. */
function heuristicAgent(rng: () => number, greed: number): Agent {
  return (gs: GameState): AIDecision => {
    if (gs.phase === 'king-captured') return { moves: [], shouldRescueKing: true };
    if (gs.phase !== 'playing' || gs.movesRemaining <= 0) return { moves: [], shouldRescueKing: false };
    const s0 = fromGameState(gs);
    const seq: number[] = [];
    let s = s0;
    const k = gs.movesRemaining;
    for (let d = 1; d <= k; d++) {
      const legal = genLegal(s, s.stm, false, k - d + 1);
      if (legal.length === 0) break;
      let chosen = legal[Math.floor(rng() * legal.length)];
      if (rng() < greed) {
        let best = -1;
        for (const m of legal) {
          const victim = Math.abs(s.b[moveTo(m)]);
          let v = VALUE[victim] * 10;
          if (!victim) {
            const c = makeMove(s, m);
            if (inCheck(c, -s.stm as Side)) v = 5;
          }
          v += rng(); // desempate
          if (v > best && (victim || v >= 5)) { best = v; chosen = m; }
        }
      }
      seq.push(chosen);
      s = makeMove(s, chosen);
      if (s.result !== 0 || s.rescueBy !== 0) break;
    }
    return { moves: toAIMoves(s0, seq), shouldRescueKing: false };
  };
}

function makeAgent(name: string, seed: number, budget: number): Agent {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  if (name === 'random') return heuristicAgent(rng, 0);
  if (name === 'casual') return heuristicAgent(rng, 0.75);
  // "medium:mistakeProb=0.3+replyDepth=1" = perfil con cambios (para experimentar).
  const [base, overrides] = name.split(':');
  const diff = base as Difficulty;
  if (!PROFILES[diff]) throw new Error(`Agente desconocido: ${name}`);
  const profile: Record<string, unknown> = { ...PROFILES[diff], timeBudgetMs: Math.min(PROFILES[diff].timeBudgetMs, budget) };
  for (const kv of overrides ? overrides.split('+') : []) {
    const [k, v] = kv.split('=');
    profile[k] = v === 'true' ? true : v === 'false' ? false : Number(v);
  }
  return (gs) => computeDecision(gs, diff, { profile: profile as unknown as SearchProfile, rng });
}

async function runJob(x: string, y: string, pairs: number, seed: number, budget: number) {
  const t0 = Date.now();
  const r = await playMatch(makeAgent(x, seed, budget), makeAgent(y, seed + 1, budget), pairs, seed);
  return { ...r, nameX: x, nameY: y, secs: (Date.now() - t0) / 1000 };
}

const DEFAULT_DUELS: [string, string][] = [
  ['easy', 'random'],
  ['easy', 'casual'],
  ['medium', 'casual'],
  ['hard', 'casual'],
  ['expert', 'casual'],
  ['medium', 'easy'],
  ['hard', 'medium'],
  ['expert', 'hard'],
];

function arg(name: string, def: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : def;
}

async function main() {
  const pairs = Number(arg('pairs', '20'));
  const seed = Number(arg('seed', '1'));
  const budget = Number(arg('budget', '700'));
  const job = arg('job', '');
  if (job) {
    const [x, y] = job.split(',');
    process.stdout.write(JSON.stringify(await runJob(x, y, pairs, seed, budget)) + '\n');
    return;
  }
  const only = arg('only', '');
  const duels: [string, string][] = only ? only.split(';').map((d) => d.split(',') as [string, string]) : DEFAULT_DUELS;
  const parallel = Math.max(1, Number(arg('jobs', String(Math.max(1, os.cpus().length - 1)))));
  const self = fileURLToPath(import.meta.url);
  const results: any[] = [];
  let next = 0;
  const t0 = Date.now();
  const worker = async () => {
    while (next < duels.length) {
      const [x, y] = duels[next++];
      const out = await new Promise<string>((resolve, reject) => {
        const child = spawn(process.execPath, ['--import', 'tsx', self, '--job', `${x},${y}`,
          '--pairs', String(pairs), '--seed', String(seed), '--budget', String(budget)], { stdio: ['ignore', 'pipe', 'inherit'] });
        let buf = '';
        child.stdout.on('data', (d) => (buf += d));
        child.on('exit', (code) => (code === 0 ? resolve(buf) : reject(new Error(`${x} vs ${y}: exit ${code}`))));
      });
      const r = JSON.parse(out.trim().split('\n').pop()!);
      results.push(r);
      const pct = ((r.x + r.draws / 2) / r.games) * 100;
      console.log(`${x.padEnd(7)} vs ${y.padEnd(7)}  ${pct.toFixed(0).padStart(3)}%  (${r.x}-${r.y}-${r.draws} de ${r.games}, ${r.avgTurns.toFixed(0)} turnos, ${r.secs.toFixed(0)}s)`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, duels.length) }, worker));
  console.log(`Total ${((Date.now() - t0) / 1000).toFixed(0)}s, ${pairs * 2} partidas por duelo, semilla ${seed}, presupuesto ${budget}ms`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
