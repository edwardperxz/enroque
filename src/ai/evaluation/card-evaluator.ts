/**
 * Card evaluator for ENROQUE AI.
 * Evaluates the strategic value of cards in a player's hand.
 */

import { GameCard } from '../../cards/card';
import { Player } from '../../core/game-state';

export interface UNOCarEvaluation {
  /** Base value of the card */
  baseValue: number;
  /** Contextual value considering game state */
  contextValue: number;
  /** Recommended action */
  recommendation: 'play' | 'save' | 'avoid';
  /** Reason for recommendation */
  reason: string;
}

/** Base values for card types (centipawns) */
export const CARD_VALUES: Record<string, number> = {
  wild: 150,
  reverse: 60,
  'draw-two': 40,
  skip: -30,
};

/** Multiplier for number card values */
const NUMBER_CARD_MULTIPLIER = 20;

/** Saved wild card value for king rescue evaluation */
export const SAVED_WILD_VALUE = 150;

/**
 * Evaluate a single card.
 * @param card - The card to evaluate
 * @param player - The player's state
 * @param isInCheck - Whether the player is in check
 * @param isEndgame - Whether the game is in endgame
 */
export function evaluateCard(
  card: GameCard,
  player?: Player,
  isInCheck: boolean = false,
  isEndgame: boolean = false
): UNOCarEvaluation {
  const baseValue = CARD_VALUES[card.type] || (card.value || 0) * NUMBER_CARD_MULTIPLIER;
  let contextValue = baseValue;
  let recommendation: 'play' | 'save' | 'avoid' = 'play';
  let reason = '';

  switch (card.type) {
    case 'wild':
      // Wild is most valuable as a king shield
      if (player?.savedWild) {
        // Already have a shield, wild gives 2 moves
        contextValue = 100;
        recommendation = 'play';
        reason = 'Ya tienes escudo, juega para 2 movimientos';
      } else if (isInCheck) {
        contextValue = 200;
        recommendation = 'save';
        reason = 'Guarda el escudo: tu rey está en peligro';
      } else if (isEndgame) {
        contextValue = 180;
        recommendation = 'save';
        reason = 'En el final, cada rey vale oro';
      } else {
        contextValue = 150;
        recommendation = 'save';
        reason = 'Guarda como escudo del rey';
      }
      break;

    case 'reverse':
      // Reverse gives 1 move + side swap
      contextValue = 60;
      if (isInCheck) {
        contextValue = 100;
        recommendation = 'play';
        reason = 'Reverse puede cambiar bando y dar 1 movimiento para escapar';
      } else {
        recommendation = 'play';
        reason = '1 movimiento para mejorar posición';
      }
      break;

    case 'skip':
      // Skip loses the turn - always negative
      contextValue = -30;
      recommendation = 'avoid';
      reason = 'Pierdes el turno';
      break;

    case 'draw-two':
      // Revives 2 pieces, loses turn
      contextValue = 40;
      if (!isEndgame && player) {
        recommendation = 'play';
        reason = 'Recupera 2 piezas';
      } else {
        recommendation = 'avoid';
        reason = 'En el final, no vale la pena perder el turno';
      }
      break;

    case 'number':
      // Value based on the number (more moves = more value)
      contextValue = (card.value || 1) * 20;
      recommendation = 'play';
      reason = `${card.value} movimientos disponibles`;
      break;
  }

  return {
    baseValue: Math.round(baseValue),
    contextValue: Math.round(contextValue),
    recommendation,
    reason,
  };
}

/**
 * Get the total value of all cards a player might have.
 */
export function totalCardValue(player?: Player): number {
  if (!player) return 0;
  let total = 0;
  if (player.savedWild) total += 150;
  return total;
}
