import { GameState } from '../../core/game-state';
import { EvaluationResult } from '../types';
import { getPositionalValue } from './piece-square-tables';
import { TurnManager } from '../../game/turn-manager';
import { evaluateCard, SAVED_WILD_VALUE } from './card-evaluator';

// Material values in centipawns
export const PIECE_VALUES: Record<string, number> = {
  pawn: 100,
  knight: 320,
  bishop: 330,
  rook: 500,
  queen: 900,
  king: 20000
};

// Evaluation weights
const WEIGHTS = {
  material: 1.0,
  position: 0.3,
  mobility: 0.15,
  kingSafety: 0.25,
  pawnStructure: 0.1,
  cardValue: 0.4,
  activity: 0.2
};

// Penalty for being in check
const CHECK_PENALTY = 50;
// Bonus for having a passed pawn
const PASSED_PAWN_BONUS = 30;
// Penalty for isolated pawn
const ISOLATED_PAWN_PENALTY = 15;
// Penalty for doubled pawn
const DOUBLED_PAWN_PENALTY = 20;
// Bonus for castled king
const CASTLED_KING_BONUS = 25;
// Bonus for king shield pawns
const KING_SHIELD_BONUS = 10;

/**
 * Evaluate a full game state.
 * Returns positive score if white is ahead, negative if black is ahead.
 */
export function evaluatePosition(gameState: GameState): EvaluationResult {
  const board = gameState.board;
  const isEndgame = isEndgamePosition(gameState);

  let materialWhite = 0;
  let materialBlack = 0;
  let positionWhite = 0;
  let positionBlack = 0;
  let pawnStructWhite = 0;
  let pawnStructBlack = 0;
  let kingSafetyWhite = 0;
  let kingSafetyBlack = 0;
  let activityWhite = 0;
  let activityBlack = 0;

  // Material and positional evaluation
  for (const [, piece] of board.pieces) {
    if (!piece.position) continue;

    const file = piece.position.file.charCodeAt(0) - 96; // 'a' = 1
    const rank = piece.position.rank;
    const isW = piece.color === 'white';

    // Material
    const matVal = PIECE_VALUES[piece.type] || 0;
    if (isW) {
      materialWhite += matVal;
    } else {
      materialBlack += matVal;
    }

    // Positional value
    const posVal = getPositionalValue(piece.type, file, rank, piece.color, isEndgame);
    if (isW) {
      positionWhite += posVal;
    } else {
      positionBlack += posVal;
    }

    // Pawn structure
    if (piece.type === 'pawn') {
      if (isW) {
        pawnStructWhite += evaluatePawnStructure(piece, board, 'white');
      } else {
        pawnStructBlack += evaluatePawnStructure(piece, board, 'black');
      }
    }

    // King safety
    if (piece.type === 'king') {
      if (isW) {
        kingSafetyWhite += evaluateKingSafety(piece, board, 'white');
      } else {
        kingSafetyBlack += evaluateKingSafety(piece, board, 'black');
      }
    }

    // Activity (centralization and open files)
    if (piece.type !== 'pawn' && piece.type !== 'king') {
      const centralization = evaluateCentralization(file, rank);
      if (isW) {
        activityWhite += centralization;
      } else {
        activityBlack += centralization;
      }
    }
  }

  // Open file bonus for rooks
  for (const [, piece] of board.pieces) {
    if (piece.type === 'rook' && piece.position) {
      const isOpenFile = isFileOpen(board, piece.position.file, piece.color);
      if (isOpenFile) {
        if (piece.color === 'white') {
          activityWhite += 25;
        } else {
          activityBlack += 25;
        }
      }
    }
  }

  // Check state
  const whiteInCheck = gameState.check?.color === 'white';
  const blackInCheck = gameState.check?.color === 'black';

  if (whiteInCheck) kingSafetyWhite -= CHECK_PENALTY;
  if (blackInCheck) kingSafetyBlack -= CHECK_PENALTY;

  // Mobility: number of legal moves
  const turnManager = new TurnManager();
  const whiteMoves = countLegalMoves(gameState, 'white', turnManager);
  const blackMoves = countLegalMoves(gameState, 'black', turnManager);
  const mobilityWhite = whiteMoves;
  const mobilityBlack = blackMoves;

  // Card evaluation — consider currentCard and saved wilds
  const cardAdvantage = gameState.currentCard ? evaluateCardValue(gameState.currentCard) : 0;
  const unoBlack = 0; // Only current card matters for the player whose turn it is

  // Saved wild cards — valuable for king rescue
  const whiteSavedWild = gameState.players.get('white')?.savedWild ? SAVED_WILD_VALUE : 0;
  const blackSavedWild = gameState.players.get('black')?.savedWild ? SAVED_WILD_VALUE : 0;

  // Reverse (colorSwapped) evaluation: when colors are swapped, the AI controls
  // the opposite army. The evaluation should still be from white's perspective
  // since the score is always scoreWhite - scoreBlack.
  // However, the AI needs to know which army it actually controls.
  // The colorSwapped flag doesn't change piece ownership, just who commands them.
  // The material and positional values remain valid regardless of who controls them.

  // Composite scores
  const scoreWhite =
    WEIGHTS.material * materialWhite +
    WEIGHTS.position * positionWhite +
    WEIGHTS.mobility * mobilityWhite +
    WEIGHTS.kingSafety * kingSafetyWhite +
    WEIGHTS.pawnStructure * (pawnStructWhite / 100) +
    WEIGHTS.cardValue * (cardAdvantage + whiteSavedWild) +
    WEIGHTS.activity * activityWhite;

  const scoreBlack =
    WEIGHTS.material * materialBlack +
    WEIGHTS.position * positionBlack +
    WEIGHTS.mobility * mobilityBlack +
    WEIGHTS.kingSafety * kingSafetyBlack +
    WEIGHTS.pawnStructure * (pawnStructBlack / 100) +
    WEIGHTS.cardValue * (unoBlack + blackSavedWild) +
    WEIGHTS.activity * activityBlack;

  return {
    score: scoreWhite - scoreBlack,
    material: materialWhite - materialBlack,
    position: positionWhite - positionBlack,
    mobility: mobilityWhite - mobilityBlack,
    kingSafety: kingSafetyWhite - kingSafetyBlack,
    pawnStructure: (pawnStructWhite - pawnStructBlack) / 100,
    cardValue: (cardAdvantage + whiteSavedWild) - (unoBlack + blackSavedWild),
    activity: activityWhite - activityBlack
  };
}

function isEndgamePosition(gameState: GameState): boolean {
  let queensRemaining = 0;
  for (const [, piece] of gameState.board.pieces) {
    if (piece.type === 'queen') queensRemaining++;
  }
  // Endgame when both queens are off the board
  return queensRemaining === 0;
}

function evaluatePawnStructure(
  pawn: any,
  board: any,
  color: 'white' | 'black'
): number {
  let score = 0;
  const file = pawn.position.file.charCodeAt(0) - 96;
  const rank = pawn.position.rank;

  // Check for passed pawn
  const isPassed = isPassedPawn(board, file, rank, color);
  if (isPassed) score += PASSED_PAWN_BONUS;

  // Check for isolated pawn
  const isIsolated = isIsolatedPawn(board, file, color);
  if (isIsolated) score -= ISOLATED_PAWN_PENALTY;

  // Check for doubled pawn
  const isDoubled = isDoubledPawn(board, file, rank, color);
  if (isDoubled) score -= DOUBLED_PAWN_PENALTY;

  return score;
}

function isPassedPawn(board: any, file: number, rank: number, color: 'white' | 'black'): boolean {
  const enemyColor = color === 'white' ? 'black' : 'white';

  for (const [, piece] of board.pieces) {
    if (piece.type !== 'pawn' || piece.color !== enemyColor) continue;
    const enemyFile = piece.position.file.charCodeAt(0) - 96;
    const enemyRank = piece.position.rank;

    // Is there an enemy pawn on the same file or adjacent files that blocks this pawn?
    if (Math.abs(file - enemyFile) <= 1) {
      if (color === 'white' && enemyRank >= rank) return false;
      if (color === 'black' && enemyRank <= rank) return false;
    }
  }
  return true;
}

function isIsolatedPawn(board: any, file: number, color: 'white' | 'black'): boolean {
  for (const [, piece] of board.pieces) {
    if (piece.type !== 'pawn' || piece.color !== color) continue;
    const pf = piece.position.file.charCodeAt(0) - 96;
    if (Math.abs(pf - file) === 1) return false;
  }
  return true;
}

function isDoubledPawn(board: any, file: number, rank: number, color: 'white' | 'black'): boolean {
  const fileChar = String.fromCharCode(96 + file);
  for (const [, piece] of board.pieces) {
    if (piece.type !== 'pawn' || piece.color !== color) continue;
    if (piece.position.file === fileChar && piece.position.rank !== rank) {
      // Check if they are on same file and one is "behind" the other
      if (color === 'white' && piece.position.rank < rank) return true;
      if (color === 'black' && piece.position.rank > rank) return true;
    }
  }
  return false;
}

function evaluateKingSafety(piece: any, board: any, color: 'white' | 'black'): number {
  let score = 0;
  const file = piece.position.file.charCodeAt(0) - 96;
  const rank = piece.position.rank;

  // King shield pawns
  const shieldFiles = [file - 1, file, file + 1];
  const shieldRank = color === 'white' ? rank - 1 : rank + 1;

  for (const sf of shieldFiles) {
    if (sf < 1 || sf > 8) continue;
    const sfChar = String.fromCharCode(96 + sf);
    const shieldPiece = board.getPieceAt({ file: sfChar, rank: shieldRank as any });
    if (shieldPiece && shieldPiece.type === 'pawn' && shieldPiece.color === color) {
      score += KING_SHIELD_BONUS;
    }
  }

  // Castled king bonus
  const homeRank = color === 'white' ? 1 : 8;
  if (piece.hasMoved) {
    // Check if the king is in a safe castled position (g1/g8 or c1/c8)
    if ((file === 7 || file === 3) && rank === homeRank && piece.hasMoved) {
      score += CASTLED_KING_BONUS;
    }
  }

  return score;
}

function evaluateCentralization(file: number, rank: number): number {
  const centerDist = Math.abs(file - 4.5) + Math.abs(rank - 4.5);
  // Closer to center = better
  return Math.max(0, 8 - centerDist);
}

function isFileOpen(board: any, file: string, color: 'white' | 'black'): boolean {
  const fileChar = file;
  for (const [, piece] of board.pieces) {
    if (piece.position?.file === fileChar && piece.type === 'pawn' && piece.color !== color) {
      return false;
    }
  }
  return true;
}

function countLegalMoves(gameState: GameState, color: 'white' | 'black', turnManager: TurnManager): number {
  let count = 0;
  for (const [, piece] of gameState.board.pieces) {
    if (piece.color !== color || !piece.position) continue;
    const moves = turnManager.getValidMoves(gameState, piece.position);
    count += moves.length;
  }
  return count;
}

function evaluateCardValue(card: any): number {
  if (!card) return 0;
  return evaluateCard(card).contextValue;
}
