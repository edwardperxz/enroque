/**
 * AIPlayer: punto de entrada de la IA de ENROQUE.
 *
 * Traduce el GameState real al motor compacto (src/ai/engine), elige la
 * secuencia completa del turno (usando TODAS las jugadas de la carta) y la
 * devuelve como AIMove[] para que la UI la ejecute con TurnManager.
 */

import { GameState } from '../core/game-state';
import { GameCard } from '../cards/card';
import { Difficulty, AIDecision, AIMove } from './types';
import { EngineState, fromGameState, makeMove, moveFrom, moveTo, sqName, NAME_FROM_TYPE } from './engine/board';
import { TurnSearch, SearchProfile, CardDistribution, distributionFromCounts, FULL_DECK_DISTRIBUTION } from './engine/search';
import { PROFILES, CARD_COUNTING } from './engine/profiles';
import { WEIGHTS, EvalWeights } from './engine/evaluate';

/**
 * Probabilidades de la próxima carta contando las cartas que quedan.
 * Usa solo la composición (lo que se deduce del descarte público), nunca el orden.
 */
export function cardDistribution(gameState: GameState): CardDistribution {
  const deck = gameState.deck;
  if (!deck || typeof deck.getAllCards !== 'function') return FULL_DECK_DISTRIBUTION;
  let cards: GameCard[] = deck.getAllCards();
  // Si el mazo se agota, se baraja el descarte.
  if (cards.length === 0) cards = deck.getDiscardPile();
  if (cards.length === 0) return FULL_DECK_DISTRIBUTION;

  const counts = { num: [0, 0, 0, 0, 0, 0], wild: 0, reverse: 0, skip: 0, drawTwo: 0 };
  for (const c of cards) {
    if (c.type === 'number') counts.num[Math.min(5, Math.max(1, c.value ?? 1))]++;
    else if (c.type === 'wild') counts.wild++;
    else if (c.type === 'reverse') counts.reverse++;
    else if (c.type === 'skip') counts.skip++;
    else if (c.type === 'draw-two') counts.drawTwo++;
  }
  return distributionFromCounts(counts);
}

export interface DecisionOptions {
  weights?: EvalWeights;
  /** Perfil de búsqueda distinto al de la dificultad (entrenamiento). */
  profile?: SearchProfile;
  rng?: () => number;
}

/** Calcula la decisión de forma síncrona (también lo usan los tests y el entrenamiento). */
export function computeDecision(
  gameState: GameState,
  difficulty: Difficulty,
  options: DecisionOptions = {}
): AIDecision {
  const weights = options.weights ?? WEIGHTS;
  const profile = options.profile ?? PROFILES[difficulty];
  const rng = options.rng ?? Math.random;
  // Rey comido: si hay escudo, siempre se rescata (si no, se pierde la partida).
  if (gameState.phase === 'king-captured') {
    const color = gameState.kingCaptureState?.capturedKing.color;
    const shouldRescueKing = !!(color && gameState.players.get(color)?.savedWild);
    return { moves: [], shouldRescueKing };
  }
  if (gameState.phase !== 'playing' || gameState.movesRemaining <= 0) {
    return { moves: [], shouldRescueKing: false };
  }

  const input = prepareSearchInput(gameState, difficulty);
  return { moves: decideFromInput(input, { weights, profile, rng }), shouldRescueKing: false };
}

/** Datos planos (clonables) que necesita la búsqueda: sirve para el Web Worker. */
export interface SearchInput {
  state: EngineState;
  movesAvailable: number;
  dist: CardDistribution;
  difficulty: Difficulty;
}

export function prepareSearchInput(gameState: GameState, difficulty: Difficulty): SearchInput {
  return {
    state: fromGameState(gameState),
    movesAvailable: gameState.movesRemaining,
    dist: CARD_COUNTING[difficulty] ? cardDistribution(gameState) : FULL_DECK_DISTRIBUTION,
    difficulty,
  };
}

export function decideFromInput(input: SearchInput, options: DecisionOptions = {}): AIMove[] {
  const s0 = input.state;
  const search = new TurnSearch(options.profile ?? PROFILES[input.difficulty], options.weights ?? WEIGHTS, options.rng ?? Math.random);
  const seq = search.chooseTurn(s0, input.movesAvailable, input.dist);

  const moves: AIMove[] = [];
  let s = s0;
  for (const m of seq) {
    const from = moveFrom(m);
    const to = moveTo(m);
    const piece = s.b[from];
    const target = s.b[to];
    const type = Math.abs(piece);
    const promotes = type === 1 && (to >> 3) === (piece > 0 ? 7 : 0);
    moves.push({
      from: sqName(from),
      to: sqName(to),
      pieceType: NAME_FROM_TYPE[type],
      captured: target !== 0 ? NAME_FROM_TYPE[Math.abs(target)] : undefined,
      promotion: promotes ? 'queen' : undefined,
    });
    s = makeMove(s, m);
  }
  return moves;
}

export class AIPlayer {
  private difficulty: Difficulty;

  constructor(difficulty: Difficulty = 'medium') {
    this.difficulty = difficulty;
  }

  /** Decide el turno completo. Asíncrono para no bloquear el render en curso. */
  selectMove(gameState: GameState): Promise<AIDecision> {
    return new Promise((resolve) => {
      setTimeout(() => {
        try {
          resolve(computeDecision(gameState, this.difficulty));
        } catch (error) {
          console.error('[AIPlayer] Error al decidir:', error);
          resolve({ moves: [], shouldRescueKing: false });
        }
      }, 0);
    });
  }

  /** Con escudo, rescatar siempre: sin rey no hay partida. */
  shouldRescueKing(gameState: GameState): boolean {
    if (gameState.phase !== 'king-captured' || !gameState.kingCaptureState) return false;
    const color = gameState.kingCaptureState.capturedKing.color;
    return !!gameState.players.get(color)?.savedWild;
  }

  setDifficulty(difficulty: Difficulty): void {
    this.difficulty = difficulty;
  }

  getDifficulty(): Difficulty {
    return this.difficulty;
  }

  cancelSearch(): void {
    // La búsqueda tiene presupuesto de tiempo propio; no hay nada que cancelar.
  }
}
