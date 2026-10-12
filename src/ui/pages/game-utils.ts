import { Position } from '../../core/position';
import { PieceType } from '../../core/piece';

/** Nombre visible de cada pieza, para mensajes y para el selector de coronación. */
export const PIECE_LABELS: Record<PieceType, string> = {
  king: 'common:pieces.king',
  queen: 'common:pieces.queen',
  rook: 'common:pieces.rook',
  bishop: 'common:pieces.bishop',
  knight: 'common:pieces.knight',
  pawn: 'common:pieces.pawn'
};

/** Helper to get translated piece label */
export const getPieceLabel = (t: (key: string) => string, type: PieceType): string => {
  return t(PIECE_LABELS[type] || `common:pieces.${type}`);
};

export const PROMOTION_CHOICES: PieceType[] = ['queen', 'rook', 'bishop', 'knight'];

/** Serializa el estado completo de la partida para enviarlo al servidor. */
export const serializeGameState = (state: any): string => {
  const piecesObj: any = {};
  for (const [key, piece] of state.board.layers) {
    piecesObj[key] = {
      type: piece.type,
      color: piece.color,
      hasMoved: piece.hasMoved,
      position: piece.position
    };
  }

  const playersObj: any = {};
  for (const [color, player] of state.players) {
    playersObj[color] = {
      color: player.color,
      savedWild: player.savedWild
    };
  }

  const capturedPiecesObj: any = { white: [], black: [] };
  for (const color of ['white', 'black'] as const) {
    const captured = state.captureTracker.getCapturedPieces(color);
    capturedPiecesObj[color] = captured.map((p: any) => ({
      type: p.type,
      color: p.color,
      originalColor: p.originalColor,
      hasMoved: p.hasMoved,
      position: p.position
    }));
  }

  return JSON.stringify({
    board: { pieces: piecesObj },
    colorSwapped: state.colorSwapped,
    players: playersObj,
    capturedPieces: capturedPiecesObj,
    currentCard: state.currentCard,
    kingCaptureState: state.kingCaptureState,
    enPassant: state.enPassant,
    check: state.check,
    phase: state.phase,
    winner: state.winner,
    turnNumber: state.turnNumber,
    deck: {
      cards: state.deck.getAllCards(),
      discardPile: state.deck.getDiscardPile()
    }
  });
};

/** Convierte "e4" en una posición del tablero. */
export const parseSquare = (square?: string): Position | null => {
  if (!square || square.length < 2) return null;
  const file = square[0] as Position['file'];
  const rank = Number(square.slice(1));
  if (file < 'a' || file > 'h' || !(rank >= 1 && rank <= 8)) return null;
  return { file, rank: rank as Position['rank'] };
};

/** Room data interface */
export interface RoomData {
  id: string;
  roomCode: string;
  status: string;
  player1Id: string;
  player2Id: string | null;
  player1Name: string;
  player2Name: string | null;
  player1Color: string;
  player2Color: string;
  currentTurn: string;
  boardState: string;
  cardState: string;
  movesRemaining: number;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  turnStartedAt: string | null;
  moves: any[];
}
