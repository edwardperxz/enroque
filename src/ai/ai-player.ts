/**
 * AIPlayer class - main entry point for AI logic.
 * Routes to the appropriate strategy based on difficulty.
 */

import { GameState, PlayerColor } from '../core/game-state';
import { GameCard } from '../cards/card';
import { Difficulty, AIDecision } from './types';
import { easyStrategy } from './strategy/easy-strategy';
import { mediumStrategy } from './strategy/medium-strategy';
import { hardStrategy } from './strategy/hard-strategy';
import { expertStrategy } from './strategy/expert-strategy';
import { evaluateCard } from './evaluation/card-evaluator';

export class AIPlayer {
  private difficulty: Difficulty;
  private abortController: AbortController | null = null;

  constructor(difficulty: Difficulty = 'medium') {
    this.difficulty = difficulty;
  }

  /**
   * Select the best move(s) for the current game state.
   * Returns a promise that resolves with the AI's decision.
   */
  selectMove(gameState: GameState): Promise<AIDecision> {
    return new Promise((resolve) => {
      // Cancel any previous search
      this.abortController?.abort();
      this.abortController = new AbortController();

      // Use setTimeout to avoid blocking the UI thread
      setTimeout(() => {
        let decision: AIDecision;

        switch (this.difficulty) {
          case 'easy':
            decision = easyStrategy(gameState);
            break;
          case 'medium':
            decision = mediumStrategy(gameState);
            break;
          case 'hard':
            decision = hardStrategy(gameState);
            break;
          case 'expert':
            decision = expertStrategy(gameState, this.abortController ?? undefined);
            break;
          default:
            decision = mediumStrategy(gameState);
        }

        resolve(decision);
      }, 0);
    });
  }

  /**
   * Select the best card to play.
   * In ENROQUE, cards are drawn, not played from hand, so this
   * evaluates the drawn card and returns whether to use it.
   */
  selectCard(gameState: GameState, availableCards: GameCard[]): GameCard | null {
    if (availableCards.length === 0) return null;

    const aiColor: PlayerColor = gameState.currentPlayer;
    const player = gameState.players.get(aiColor);
    const inCheck = gameState.check?.color === aiColor;
    const isEndgame = this.isEndgame(gameState);

    // Evaluate each card
    let bestCard: GameCard | null = null;
    let bestValue = -Infinity;

    for (const card of availableCards) {
      const evaluation = evaluateCard(card, player, inCheck, isEndgame);
      if (evaluation.contextValue > bestValue) {
        bestValue = evaluation.contextValue;
        bestCard = card;
      }
    }

    return bestCard;
  }

  /**
   * Decide whether to rescue the king when it's been captured.
   */
  shouldRescueKing(gameState: GameState): boolean {
    if (gameState.phase !== 'king-captured') return false;
    if (!gameState.kingCaptureState) return false;

    const kingColor = gameState.kingCaptureState.capturedKing.color;
    const player = gameState.players.get(kingColor);

    // Must have a saved wild
    if (!player?.savedWild) return false;

    // Always rescue - the king is essential
    return true;
  }

  /**
   * Set the difficulty level.
   */
  setDifficulty(difficulty: Difficulty): void {
    this.difficulty = difficulty;
  }

  /**
   * Get the current difficulty.
   */
  getDifficulty(): Difficulty {
    return this.difficulty;
  }

  /**
   * Check if the game is in endgame phase.
   */
  private isEndgame(gameState: GameState): boolean {
    let queens = 0;
    for (const [, piece] of gameState.board.pieces) {
      if ((piece as any).type === 'queen') queens++;
    }
    return queens <= 1;
  }

  /**
   * Cancel any ongoing search.
   */
  cancelSearch(): void {
    this.abortController?.abort();
    this.abortController = null;
  }
}
