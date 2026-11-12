/**
 * Arena de partidas IA contra IA con las reglas reales (GameManager + TurnManager),
 * reproduciendo el flujo de GamePage: robar carta, jugar todas las jugadas,
 * rescatar al rey con el Wild, y el Reverse cambiando quién manda en cada ejército.
 */

import { GameManager, GameState, PlayerColor } from '../../src/core/game-state';
import { TurnManager } from '../../src/game/turn-manager';
import { Position } from '../../src/core/position';
import type { AIDecision } from '../../src/ai/types';

export type Agent = (gs: GameState) => AIDecision | Promise<AIDecision>;

export interface GameResult {
  /** 'A' = quien empezó con blancas, 'B' = quien empezó con negras. */
  winner: 'A' | 'B' | null;
  turns: number;
  reason: string;
}

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseSquare(sq: string): Position {
  return { file: sq[0] as Position['file'], rank: parseInt(sq.slice(1)) as Position['rank'] };
}

/** Quién manda ahora sobre un ejército ('A' empezó con blancas). */
function controller(gs: GameState, color: PlayerColor): 'A' | 'B' {
  return (color === 'white') !== gs.colorSwapped ? 'A' : 'B';
}

export async function playGame(agentA: Agent, agentB: Agent, seed: number, maxTurns = 400): Promise<GameResult> {
  const gm = new GameManager();
  const gs = gm.getState();
  const tm = new TurnManager();

  // Mazo reproducible: misma semilla = mismas cartas (para partidas por parejas).
  const rng = mulberry32(seed);
  const cards = gs.deck.getAllCards();
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  gs.deck.setCards(cards);

  const agentOf = (who: 'A' | 'B') => (who === 'A' ? agentA : agentB);
  let turns = 0;

  while (turns < maxTurns) {
    if (gs.phase === 'finished') break;
    if (gs.phase === 'draw') return { winner: null, turns, reason: 'draw' };

    if (gs.phase === 'king-captured') {
      const victimColor = gs.kingCaptureState!.capturedKing.color;
      const decision = await agentOf(controller(gs, victimColor))(gs);
      if (decision.shouldRescueKing) {
        tm.attemptKingRescue(gs);
      } else {
        gs.phase = 'finished';
        gs.winner = victimColor === 'white' ? 'black' : 'white';
        break;
      }
      continue;
    }

    turns++;
    const start = tm.startTurn(gs);
    if (start.skipped || gs.movesRemaining === 0) continue;

    const mover = controller(gs, gs.currentPlayer);
    const decision = await agentOf(mover)(gs);
    for (const mv of decision.moves) {
      if (gs.phase !== 'playing' || gs.movesRemaining <= 0) break;
      const res = tm.makeMove(gs, parseSquare(mv.from), parseSquare(mv.to), 'queen');
      if (!res.success) break;
    }
    // Como GamePage: si sobran jugadas (o una falló), se termina el turno.
    if (gs.phase === 'playing' && gs.movesRemaining > 0) tm.endTurn(gs);
  }

  if (gs.phase === 'finished' && gs.winner) {
    return { winner: controller(gs, gs.winner), turns, reason: 'win' };
  }
  return { winner: null, turns, reason: gs.phase === 'draw' ? 'draw' : 'max-turns' };
}

export interface MatchScore {
  winsA: number;
  winsB: number;
  draws: number;
  games: number;
  avgTurns: number;
}

/**
 * Enfrenta a dos agentes en `pairs` parejas de partidas con el mismo mazo y
 * colores invertidos (reduce mucho la varianza de las cartas).
 */
export async function playMatch(agentX: Agent, agentY: Agent, pairs: number, seedBase: number): Promise<{ x: number; y: number; draws: number; games: number; avgTurns: number }> {
  let x = 0;
  let y = 0;
  let draws = 0;
  let turns = 0;
  for (let i = 0; i < pairs; i++) {
    const seed = seedBase + i * 7919;
    const g1 = await playGame(agentX, agentY, seed);
    const g2 = await playGame(agentY, agentX, seed);
    turns += g1.turns + g2.turns;
    if (g1.winner === 'A') x++; else if (g1.winner === 'B') y++; else draws++;
    if (g2.winner === 'A') y++; else if (g2.winner === 'B') x++; else draws++;
  }
  return { x, y, draws, games: pairs * 2, avgTurns: turns / (pairs * 2) };
}
