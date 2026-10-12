/**
 * Easy strategy: Random valid moves.
 * No evaluation - just picks a random legal move.
 * Target response time: <100ms
 */

import { GameState, PlayerColor } from '../../core/game-state';
import { TurnManager } from '../../game/turn-manager';
import { Position } from '../../core/position';
import { Piece } from '../../core/piece';
import { MoveValidator } from '../../chess/move-validator';
import { AIDecision, AIMove } from '../types';

export function easyStrategy(gameState: GameState): AIDecision {
  const aiColor: PlayerColor = gameState.currentPlayer;
  const turnManager = new TurnManager();
  const moves: AIMove[] = [];
  const allPieceMoves: { from: Position; to: Position; piece: Piece }[] = [];

  // Collect all legal moves
  const validator = new MoveValidator();
  for (const [, piece] of gameState.board.pieces) {
    const p = piece as Piece;
    if (p.color !== aiColor) continue;
    if (!p.position) continue;

    const validDestinations = validator.getValidMoves(gameState.board, p, p.position, gameState.enPassant);
    for (const dest of validDestinations) {
      allPieceMoves.push({ from: p.position, to: dest, piece: p });
    }
  }

  // Pick 1-2 random moves based on remaining moves
  const numMoves = Math.min(gameState.movesRemaining || 1, allPieceMoves.length);

  // Shuffle and pick
  const shuffled = [...allPieceMoves].sort(() => Math.random() - 0.5);
  const selected = shuffled.slice(0, numMoves);

  for (const move of selected) {
    const from = `${move.from.file}${move.from.rank}`;
    const to = `${move.to.file}${move.to.rank}`;

    // Determine capture
    const targetPiece = gameState.board.getPieceAt(move.to);

    // Check for promotion
    const promotion = turnManager.isPromotion(gameState, move.from, move.to)
      ? 'queen' // Always promote to queen for easy mode
      : undefined;

    moves.push({
      from,
      to,
      pieceType: move.piece.type,
      captured: targetPiece?.type,
      promotion,
    });
  }

  return {
    moves,
    shouldRescueKing: false,
  };
}
