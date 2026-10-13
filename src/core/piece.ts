import { Position } from './position';

export type PieceColor = 'white' | 'black';
export type PieceType = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';

export interface Piece {
  id: string;
  type: PieceType;
  color: PieceColor;
  position: Position | null;
  hasMoved: boolean;
  originalColor: PieceColor;  // Para rastrear color original después de flip
  isPromotedPawn?: boolean;   // true si esta pieza es un peón coronado
}

export class PieceFactory {
  static create(type: PieceType, color: PieceColor, pos: Position): Piece {
    return {
      id: `${color}-${type}-${pos.file}${pos.rank}`,
      type,
      color,
      position: pos,
      hasMoved: false,
      originalColor: color
    };
  }
}
