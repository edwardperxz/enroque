/**
 * Medium strategy: Minimax depth 2 with basic evaluation.
 * Target response time: <1s
 */

import { GameState, PlayerColor } from '../../core/game-state';
import { PieceType } from '../../core/piece';
import { findBestMove } from '../search/minimax';
import { AIDecision, AIMove } from '../types';
import { ChessBoard } from '../../core/board';
import { MoveValidator } from '../../chess/move-validator';
import { Position } from '../../core/position';

export function mediumStrategy(gameState: GameState): AIDecision {
  const aiColor: PlayerColor = gameState.currentPlayer;
  const moves: AIMove[] = [];
  const numMoves = Math.min(gameState.movesRemaining || 1, 3);

  let currentState = gameState;

  for (let i = 0; i < numMoves; i++) {
    const result = findBestMove(currentState, 2, aiColor);

    if (!result.move) break;

    const from = `${result.move.from.file}${result.move.from.rank}`;
    const to = `${result.move.to.file}${result.move.to.rank}`;

    // Get piece type
    const piece = currentState.board.getPieceAt(result.move.from);
    const pieceType = piece?.type || 'pawn';

    // Check for capture
    const targetPiece = currentState.board.getPieceAt(result.move.to);

    // Check for promotion
    let promotion: PieceType | undefined;
    if (pieceType === 'pawn') {
      const promoRank = aiColor === 'white' ? 8 : 1;
      if (result.move.to.rank === promoRank) {
        promotion = 'queen';
      }
    }

    moves.push({
      from,
      to,
      pieceType,
      captured: targetPiece?.type,
      promotion,
    });

    // Apply the move to get next state
    currentState = applyMove(currentState, aiColor, result.move.from, result.move.to, promotion);
  }

  return {
    moves,
    shouldRescueKing: false,
  };
}

/** Apply a move to create the next state — handles castling, en passant, promotion */
function applyMove(
  gameState: GameState,
  mover: PlayerColor,
  from: Position,
  to: Position,
  promotion?: PieceType
): GameState {
  const newBoard = new ChessBoard();
  for (const [key, piece] of gameState.board.pieces) {
    newBoard.pieces.set(key, {
      ...piece,
      position: piece.position ? { ...piece.position } : null,
    });
  }

  const piece = newBoard.getPieceAt(from);
  if (!piece) return gameState;

  // En passant capture
  if (piece.type === 'pawn' && gameState.enPassant) {
    const ep = gameState.enPassant;
    if (to.file === ep.target.file && to.rank === ep.target.rank) {
      newBoard.removePiece(ep.victim);
    }
  }

  // Castling: move the rook too
  if (piece.type === 'king' && Math.abs(getFileIndex(from.file) - getFileIndex(to.file)) === 2) {
    if (to.file === 'g') {
      const rook = newBoard.getPieceAt({ file: 'h', rank: from.rank });
      if (rook) {
        newBoard.removePiece({ file: 'h', rank: from.rank });
        newBoard.setPiece(rook, { file: 'f', rank: from.rank });
      }
    } else if (to.file === 'c') {
      const rook = newBoard.getPieceAt({ file: 'a', rank: from.rank });
      if (rook) {
        newBoard.removePiece({ file: 'a', rank: from.rank });
        newBoard.setPiece(rook, { file: 'd', rank: from.rank });
      }
    }
  }

  // Capture
  const captured = newBoard.getPieceAt(to);
  if (captured) newBoard.removePiece(to);

  // Move
  newBoard.removePiece(from);
  piece.position = to;
  piece.hasMoved = true;

  if (promotion) piece.type = promotion;

  newBoard.setPiece(piece, to);

  const newState: GameState = {
    ...gameState,
    board: newBoard,
    players: new Map(gameState.players),
    currentPlayer: mover === 'white' ? 'black' : 'white',
    enPassant: null,
    colorSwapped: gameState.colorSwapped,
  };

  // Update check
  const enemy: PlayerColor = mover === 'white' ? 'black' : 'white';
  const inCheck = MoveValidator.isKingInCheck(newBoard, enemy);
  newState.check = inCheck ? { color: enemy } : null;

  // King captured
  if (captured && captured.type === 'king') {
    newState.phase = 'finished';
    newState.winner = mover;
  }

  return newState;
}

function getFileIndex(file: Position['file']): number {
  return file.charCodeAt(0) - 'a'.charCodeAt(0);
}
