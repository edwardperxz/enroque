import { Position } from './position';
import { Piece, PieceFactory } from './piece';

interface MoveResult {
  success: boolean;
  captured?: Piece;
  reason?: string;
}

export class ChessBoard {
  pieces: Map<string, Piece> = new Map();

  private posToKey(pos: Position): string {
    return `${pos.file}-${pos.rank}`;
  }

  getPieceAt(pos: Position): Piece | undefined {
    return this.pieces.get(this.posToKey(pos));
  }

  setPiece(piece: Piece, pos: Position): void {
    piece.position = pos;
    this.pieces.set(this.posToKey(pos), piece);
  }

  removePiece(pos: Position): Piece | undefined {
    const key = this.posToKey(pos);
    const piece = this.pieces.get(key);
    if (piece) {
      this.pieces.delete(key);
      piece.position = null;
    }
    return piece;
  }

  movePiece(from: Position, to: Position): MoveResult {
    const piece = this.getPieceAt(from);
    if (!piece) {
      return { success: false, reason: 'No hay pieza en la posición origen' };
    }

    const captured = this.getPieceAt(to);
    if (captured) {
      this.removePiece(to);
    }

    this.removePiece(from);
    this.setPiece(piece, to);
    piece.hasMoved = true;

    return { success: true, captured };
  }

  clone(): ChessBoard {
    const newBoard = new ChessBoard();
    for (const [key, piece] of this.pieces) {
      newBoard.pieces.set(key, { ...piece });
    }
    return newBoard;
  }

  setupInitialBoard(): void {
    const backRank: Array<'rook' | 'knight' | 'bishop' | 'queen' | 'king'> =
      ['rook', 'knight', 'bishop', 'queen', 'king', 'bishop', 'knight', 'rook'];
    const files: Array<'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h'> =
      ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

    // Piezas blancas
    for (let i = 0; i < 8; i++) {
      this.setPiece(
        PieceFactory.create(backRank[i], 'white', { file: files[i], rank: 1 }),
        { file: files[i], rank: 1 }
      );
      this.setPiece(
        PieceFactory.create('pawn', 'white', { file: files[i], rank: 2 }),
        { file: files[i], rank: 2 }
      );
    }

    // Piezas negras
    for (let i = 0; i < 8; i++) {
      this.setPiece(
        PieceFactory.create(backRank[i], 'black', { file: files[i], rank: 8 }),
        { file: files[i], rank: 8 }
      );
      this.setPiece(
        PieceFactory.create('pawn', 'black', { file: files[i], rank: 7 }),
        { file: files[i], rank: 7 }
      );
    }
  }
}
