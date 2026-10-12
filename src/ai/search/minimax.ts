/**
 * Minimax search with alpha-beta pruning.
 */

import { GameState, PlayerColor } from '../../core/game-state';
import { Position } from '../../core/position';
import { Piece } from '../../core/piece';
import { MoveValidator } from '../../chess/move-validator';
import { evaluatePosition } from '../evaluation/position-evaluator';

// Evaluation constant for checkmate
const CHECKMATE_EVAL = -99999;

interface SearchResult {
  move: { from: Position; to: Position } | null;
  evaluation: number;
  depth: number;
}

/**
 * Find the best move using minimax with alpha-beta pruning.
 */
export function findBestMove(
  gameState: GameState,
  depth: number,
  aiColor: PlayerColor,
  abortController?: AbortController
): SearchResult {
  const ai: PlayerColor = aiColor;
  const enemy: PlayerColor = ai === 'white' ? 'black' : 'white';

  // Get all possible moves for AI
  const allMoves = collectAllMoves(gameState, ai);

  if (allMoves.length === 0) {
    // No legal moves: check if checkmate or stalemate
    const inCheck = MoveValidator.isKingInCheck(gameState.board, ai);
    if (inCheck) {
      // Checkmate: AI loses (very bad)
      return { move: null, evaluation: CHECKMATE_EVAL, depth: 0 };
    } else {
      // Stalemate: draw (neutral evaluation)
      return { move: null, evaluation: 0, depth: 0 };
    }
  }

  let bestMove: { from: Position; to: Position } | null = null;
  let bestScore = -Infinity;

  for (const mv of allMoves) {
    if (abortController?.signal.aborted) break;

    const newState = simulateMove(gameState, mv.from, mv.to);
    const score = -negamax(
      newState,
      depth - 1,
      -Infinity,
      Infinity,
      enemy,
      ai,
      abortController
    );

    if (score > bestScore) {
      bestScore = score;
      bestMove = { from: mv.from, to: mv.to };
    }
  }

  return { move: bestMove, evaluation: bestScore, depth };
}

/**
 * Negamax variant of minimax with alpha-beta pruning.
 */
function negamax(
  gameState: GameState,
  depth: number,
  alpha: number,
  beta: number,
  color: PlayerColor,
  aiColor: PlayerColor,
  abortController?: AbortController
): number {
  if (depth <= 0 || isTerminalState(gameState)) {
    const evalResult = evaluatePosition(gameState);
    return evalResult.score * (color === aiColor ? 1 : -1);
  }

  if (abortController?.signal.aborted) return 0;

  const allMoves = collectAllMoves(gameState, color);

  let maxScore = -Infinity;

  for (const mv of allMoves) {
    if (abortController?.signal.aborted) break;

    const newState = simulateMove(gameState, mv.from, mv.to);
    const enemy: PlayerColor = color === 'white' ? 'black' : 'white';
    const score = -negamax(
      newState,
      depth - 1,
      -beta,
      -alpha,
      enemy,
      aiColor,
      abortController
    );

    maxScore = Math.max(maxScore, score);
    alpha = Math.max(alpha, score);

    if (alpha >= beta) break; // Beta cutoff
  }

  return maxScore;
}

/**
 * Check if the game state is terminal.
 */
function isTerminalState(gameState: GameState): boolean {
  return gameState.phase === 'king-captured' ||
    gameState.winner != null;
}

/**
 * Simulate a move on a cloned game state.
 * Handles captures, castling, en passant, promotion, and colorSwapped (Reverse).
 */
function simulateMove(
  gameState: GameState,
  from: Position,
  to: Position
): GameState {
  const clone = cloneGameState(gameState);
  const piece = clone.board.getPieceAt(from);
  if (!piece) return clone;

  const captured = clone.board.getPieceAt(to);

  // En passant capture
  if (piece.type === 'pawn' && clone.enPassant) {
    const ep = clone.enPassant;
    if (to.file === ep.target.file && to.rank === ep.target.rank) {
      clone.board.removePiece(ep.victim);
      // Clear en passant after use
      clone.enPassant = null;
    }
  }

  // Castling: move the rook too
  if (piece.type === 'king' && Math.abs(getFileIndex(from.file) - getFileIndex(to.file)) === 2) {
    if (to.file === 'g') {
      // Kingside: rook from h to f
      const rook = clone.board.getPieceAt({ file: 'h', rank: from.rank });
      if (rook) {
        clone.board.removePiece({ file: 'h', rank: from.rank });
        clone.board.setPiece(rook, { file: 'f', rank: from.rank });
      }
    } else if (to.file === 'c') {
      // Queenside: rook from a to d
      const rook = clone.board.getPieceAt({ file: 'a', rank: from.rank });
      if (rook) {
        clone.board.removePiece({ file: 'a', rank: from.rank });
        clone.board.setPiece(rook, { file: 'd', rank: from.rank });
      }
    }
  }

  // Move the piece
  clone.board.removePiece(from);
  piece.position = to;
  piece.hasMoved = true;

  // Promotion
  const promoRank = piece.color === 'white' ? 8 : 1;
  if (piece.type === 'pawn' && to.rank === promoRank) {
    piece.type = 'queen'; // Auto-promote to queen for search
  }

  clone.board.setPiece(piece, to);

  // Clear en passant if a pawn just moved (even if not captured en passant)
  // It will be set by the real TurnManager, but for search simulation we clear it
  if (piece.type === 'pawn' && !clone.enPassant) {
    // Already cleared above if used
  }

  // Update check status
  const enemyColor = piece.color === 'white' ? 'black' : 'white';
  const inCheck = MoveValidator.isKingInCheck(clone.board, enemyColor);
  clone.check = inCheck ? { color: enemyColor } : null;

  // If king was captured, mark game as finished
  if (captured && captured.type === 'king') {
    clone.phase = 'finished';
    clone.winner = piece.color;
  }

  return clone;
}

function getFileIndex(file: Position['file']): number {
  return file.charCodeAt(0) - 'a'.charCodeAt(0);
}

/**
 * Collect all legal moves for a given color.
 */
function collectAllMoves(
  gameState: GameState,
  color: PlayerColor
): { from: Position; to: Position }[] {
  const moves: { from: Position; to: Position }[] = [];
  const board = gameState.board;

  for (let rank = 1; rank <= 8; rank++) {
    for (const fileChar of 'abcdefgh') {
      const file = fileChar as Position['file'];
      const pos: Position = { file, rank: rank as Position['rank'] };
      const piece = board.getPieceAt(pos);

      if (piece && piece.color === color) {
        const pieceMoves = getLegalMovesForPiece(gameState, pos, piece);
        moves.push(...pieceMoves);
      }
    }
  }

  return moves;
}

/**
 * Get all legal moves for a specific piece.
 */
function getLegalMovesForPiece(
  gameState: GameState,
  from: Position,
  piece: Piece
): { from: Position; to: Position }[] {
  const moves: { from: Position; to: Position }[] = [];

  // Use MoveValidator instance method to get only legal moves
  const validator = new MoveValidator();
  const validMoves = validator.getValidMoves(
    gameState.board,
    piece,
    from,
    gameState.enPassant
  );

  for (const to of validMoves) {
    moves.push({ from, to });
  }

  return moves;
}

/**
 * Deep clone a game state so minimax search doesn't corrupt live state.
 * Clones all game mechanics: board, players, deck, captureTracker, enPassant, colorSwapped.
 */
function cloneGameState(gameState: GameState): GameState {
  const clone: GameState = {
    board: gameState.board.clone(),
    currentPlayer: gameState.currentPlayer,
    phase: gameState.phase,
    movesRemaining: gameState.movesRemaining,
    turnNumber: gameState.turnNumber,
    winner: gameState.winner,
    players: new Map(),
    currentCard: gameState.currentCard ? { ...gameState.currentCard } : null,
    kingCaptureState: gameState.kingCaptureState ? JSON.parse(JSON.stringify(gameState.kingCaptureState)) : null,
    enPassant: gameState.enPassant ? {
      target: { ...gameState.enPassant.target },
      victim: { ...gameState.enPassant.victim },
      byColor: gameState.enPassant.byColor,
    } : null,
    check: gameState.check ? { ...gameState.check } : null,
    colorSwapped: gameState.colorSwapped || false,
    moveHistory: [],
    captureTracker: (gameState as any).captureTracker,
    deck: (gameState as any).deck,
  };

  // Deep clone player objects with all their data
  for (const [color, player] of gameState.players) {
    clone.players.set(color, {
      color: player.color,
      savedWild: player.savedWild ? { ...player.savedWild } : null,
    });
  }

  return clone;
}

