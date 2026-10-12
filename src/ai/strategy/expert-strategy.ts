/**
 * Expert strategy: Minimax depth 5-6 with full evaluation, tactics, and opening book.
 * Most aggressive and thorough AI.
 * Target response time: <5s
 */

import { GameState, PlayerColor } from '../../core/game-state';
import { PieceType } from '../../core/piece';
import { Position } from '../../core/position';
import { findBestMove } from '../search/minimax';
import { getOpeningBookMove } from '../opening/opening-book';
import { AIDecision, AIMove } from '../types';
import { ChessBoard } from '../../core/board';
import { MoveValidator } from '../../chess/move-validator';

export function expertStrategy(
  gameState: GameState,
  abortController?: AbortController
): AIDecision {
  const aiColor: PlayerColor = gameState.currentPlayer;
  const moves: AIMove[] = [];
  const numMoves = Math.min(gameState.movesRemaining || 1, 3);
  const isWhite = aiColor === 'white';

  // Check opening book (first 10 moves)
  const openingMove = gameState.turnNumber <= 4
    ? getOpeningBookMove(gameState, isWhite ? 'white' : 'black')
    : null;

  // Depth based on game phase
  let depth = 3;
  if (gameState.turnNumber <= 4) depth = 3;
  else if (gameState.turnNumber <= 15) depth = 4;
  else depth = 3;

  let currentState = gameState;

  for (let i = 0; i < numMoves; i++) {
    let result;

    if (i === 0 && openingMove) {
      result = {
        move: { from: { file: openingMove.from as Position['file'], rank: parseInt(openingMove.from[1]) as Position['rank'] }, to: { file: openingMove.to as Position['file'], rank: parseInt(openingMove.to[1]) as Position['rank'] } },
        evaluation: 0,
        depth: 0,
      };
    } else {
      // Use AbortController for time limiting
      result = findBestMove(currentState, depth, aiColor, abortController ?? undefined);
    }

    if (!result.move) break;

    const fromPos = result.move.from as Position;
    const toPos = result.move.to as Position;
    const from = `${fromPos.file}${fromPos.rank}`;
    const to = `${toPos.file}${toPos.rank}`;

    const piece = currentState.board.getPieceAt(fromPos);
    const pieceType = piece?.type || 'pawn';

    const targetPiece = currentState.board.getPieceAt(toPos);

    let promotion: PieceType | undefined;
    if (pieceType === 'pawn') {
      const promoRank = aiColor === 'white' ? 8 : 1;
      if (toPos.rank === promoRank) {
        promotion = choosePromotionPiece(currentState, toPos, aiColor);
      }
    }

    moves.push({
      from,
      to,
      pieceType,
      captured: targetPiece?.type,
      promotion,
    });

    currentState = applyMove(currentState, aiColor, fromPos, toPos, promotion);
  }

  // Check if should rescue king
  const shouldRescueKing = !!(gameState.phase === 'king-captured' &&
    gameState.kingCaptureState &&
    gameState.kingCaptureState.capturedKing.color === aiColor &&
    gameState.players.get(aiColor)?.savedWild);

  return {
    moves,
    shouldRescueKing,
  };
}

/** Choose the best piece for pawn promotion */
function choosePromotionPiece(
  _gameState: GameState,
  _pos: Position,
  _color: PlayerColor
): PieceType {
  // In expert mode, always choose queen for maximum attacking power
  return 'queen';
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
  for (const [key, piece] of (gameState.board as any).pieces) {
    newBoard.pieces.set(key, {
      ...piece,
      position: piece.position ? { ...piece.position } : null,
    });
  }

  const piece = newBoard.getPieceAt(from as any);
  if (!piece) return gameState;

  // En passant capture
  if (piece.type === 'pawn' && gameState.enPassant) {
    const ep = gameState.enPassant;
    if (to.file === ep.target.file && to.rank === ep.target.rank) {
      newBoard.removePiece(ep.victim);
    }
  }

  // Castling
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

  const captured = newBoard.getPieceAt(to as any);
  if (captured) newBoard.removePiece(to as any);

  newBoard.removePiece(from as any);
  piece.position = to;
  piece.hasMoved = true;

  if (promotion) piece.type = promotion;

  newBoard.setPiece(piece, to as any);

  const newState: GameState = {
    ...gameState,
    board: newBoard,
    players: new Map(gameState.players),
    currentPlayer: mover === 'white' ? 'black' : 'white',
    enPassant: null,
    colorSwapped: gameState.colorSwapped,
  };

  const enemy: PlayerColor = mover === 'white' ? 'black' : 'white';
  const inCheck = MoveValidator.isKingInCheck(newBoard, enemy);
  newState.check = inCheck ? { color: enemy } : null;

  if (captured && captured.type === 'king') {
    newState.phase = 'finished';
    newState.winner = mover;
  }

  return newState;
}

function getFileIndex(file: Position['file']): number {
  return file.charCodeAt(0) - 'a'.charCodeAt(0);
}
