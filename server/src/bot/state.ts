/**
 * Reconstruye el GameState de una sala a partir de lo guardado en la base de datos,
 * igual que hace el cliente al recibir el estado (GamePage.applyServerState).
 */

import { GameManager, PieceFactory, ChessBoard, serializeGameState } from './engine.js';
import type { GameState, PlayerColor } from './engine.js';

export const parseJson = (raw: unknown): any => {
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const boardFrom = (boardData: any): ChessBoard => {
  const board = new ChessBoard();
  const pieces = boardData?.pieces;
  if (!pieces || typeof pieces !== 'object' || Array.isArray(pieces)) return board;
  for (const [key, raw] of Object.entries(pieces)) {
    const pd = raw as any;
    const [file, rankStr] = key.includes('-') ? key.split('-') : [key.charAt(0), key.substring(1)];
    const pos = pd.position || { file, rank: parseInt(rankStr) };
    if (!pos.file || isNaN(pos.rank)) continue;
    const piece = PieceFactory.create(pd.type, pd.color, { file: pos.file, rank: pos.rank });
    piece.hasMoved = pd.hasMoved || false;
    board.pieces.set(`${pos.file}-${pos.rank}`, piece);
  }
  return board;
};

interface RoomLike {
  boardState: string;
  cardState: string;
  currentTurn: string;
  movesRemaining: number;
}

/** GameState completo de la sala (el mazo nuevo y barajado si aún no se robó ninguna carta). */
export function hydrateGameState(room: RoomLike): GameState {
  const gs = new GameManager().getState();
  const full = parseJson(room.boardState);

  if (full) {
    if (full.board) gs.board = boardFrom(full.board);
    else if (full.pieces) gs.board = boardFrom(full);

    if (full.players) {
      for (const [color, pd] of Object.entries(full.players as Record<string, any>)) {
        const player = gs.players.get(color as PlayerColor);
        if (player) player.savedWild = pd?.savedWild || null;
      }
    }

    if (full.currentCard !== undefined) gs.currentCard = full.currentCard;

    if (full.capturedPieces) {
      for (const color of ['white', 'black'] as const) {
        const list = full.capturedPieces[color];
        if (!Array.isArray(list)) continue;
        gs.captureTracker.clear(color);
        for (const pd of list) {
          const piece = PieceFactory.create(pd.type, pd.color, pd.position || { file: 'a', rank: 1 });
          piece.hasMoved = pd.hasMoved || false;
          piece.originalColor = pd.originalColor || pd.color;
          piece.position = null;
          gs.captureTracker.addCapturedPiece(piece);
        }
      }
    }

    if (full.deck?.cards) gs.deck.setCards(full.deck.cards);
    if (full.deck?.discardPile) gs.deck.setDiscardPile(full.deck.discardPile);
    if (full.kingCaptureState !== undefined) gs.kingCaptureState = full.kingCaptureState;
    if (full.enPassant !== undefined) gs.enPassant = full.enPassant;
    if (full.check !== undefined) gs.check = full.check;
    if (full.winner !== undefined) gs.winner = full.winner;
    if (full.phase) gs.phase = full.phase;
    if (full.turnNumber !== undefined) gs.turnNumber = full.turnNumber;
    if (Array.isArray(full.moveHistory)) gs.moveHistory = full.moveHistory;
    gs.colorSwapped = !!full.colorSwapped;
  }

  gs.currentPlayer = (String(room.currentTurn || 'WHITE').toLowerCase() as PlayerColor) || 'white';
  gs.movesRemaining = room.movesRemaining || 0;

  const cardState = parseJson(room.cardState);
  if (cardState?.currentCard && !gs.currentCard) gs.currentCard = cardState.currentCard;

  return gs;
}

/** Estado de cartas tal como lo envía el cliente junto a cada jugada. */
export const serializeCardState = (gs: GameState): string =>
  JSON.stringify({
    currentCard: gs.currentCard,
    deck: gs.deck.getAllCards(),
    discardPile: gs.deck.getDiscardPile(),
  });

export { serializeGameState };
