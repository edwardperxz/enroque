import { Piece, PieceType } from '../core/piece';
import { Position, PositionUtils, Rank } from '../core/position';
import { ChessBoard } from '../core/board';

type PieceColor = 'white' | 'black';

export class CaptureTracker {
  private capturedPieces: Map<PieceColor, Piece[]> = new Map([
    ['white', []],
    ['black', []]
  ]);

  addCapturedPiece(piece: Piece): void {
    const pieces = this.capturedPieces.get(piece.color) || [];
    pieces.push(piece);
    this.capturedPieces.set(piece.color, pieces);
  }

  /**
   * Copia independiente: las simulaciones (búsqueda de la IA) capturan piezas
   * y no deben ensuciar el registro de la partida real.
   */
  clone(): CaptureTracker {
    const copy = new CaptureTracker();
    for (const color of ['white', 'black'] as PieceColor[]) {
      copy.capturedPieces.set(color, [...(this.capturedPieces.get(color) || [])]);
    }
    return copy;
  }

  /** Devuelve una copia: el array interno no debe mutarse desde fuera. */
  getCapturedPieces(color: PieceColor): Piece[] {
    return [...(this.capturedPieces.get(color) || [])];
  }

  /** Saca la última pieza capturada (se usa para recuperar el rey al rescatarlo). */
  removeLastCaptured(color: PieceColor): Piece | undefined {
    const pieces = this.capturedPieces.get(color) || [];
    const piece = pieces.pop();
    this.capturedPieces.set(color, pieces);
    return piece;
  }

  clear(color: PieceColor): void {
    this.capturedPieces.set(color, []);
  }

  /**
   * Revive las `count` piezas capturadas más recientes (carta +2).
   * Si una pieza fue coronada, vuelve como peón (tipo original).
   * Si una pieza no tiene hueco razonable, se queda capturada.
   * Si hay menos de `count` piezas, devuelve solo las disponibles.
   */
  restorePieces(color: PieceColor, count: number, board: ChessBoard): Piece[] {
    const captured = this.capturedPieces.get(color) || [];
    const restored: Piece[] = [];
    const skipped: Piece[] = [];

    while (restored.length < count && captured.length > 0) {
      const piece = captured.pop()!;

      // Si la pieza fue coronada, restaurar como peón (tipo original)
      const pieceToRestore = piece.originalType && piece.originalType !== piece.type
        ? { ...piece, type: piece.originalType }
        : piece;

      const startPos = this.findValidStartPosition(pieceToRestore, board);
      if (startPos) {
        pieceToRestore.position = startPos;
        pieceToRestore.hasMoved = true;
        board.setPiece(pieceToRestore, startPos);
        restored.push(pieceToRestore);
      } else {
        skipped.push(piece);
      }
    }

    // Las que no cupieron vuelven al montón, conservando el orden original.
    this.capturedPieces.set(color, [...captured, ...skipped.reverse()]);
    return restored;
  }

  private findValidStartPosition(piece: Piece, board: ChessBoard): Position | null {
    // Buscar posición inicial de la pieza
    const startPositions = this.getInitialPositions(piece.type, piece.originalColor);

    for (const pos of startPositions) {
      if (!board.getPieceAt(pos)) {
        return pos;
      }
    }

    // Si su casilla inicial está ocupada, la más cercana libre en la misma
    // columna avanzando hacia el centro: así una torre no reaparece en d5.
    const direction = piece.originalColor === 'white' ? 1 : -1;
    for (const start of startPositions) {
      for (let rank = start.rank + direction; rank >= 1 && rank <= 8; rank += direction) {
        const pos: Position = { file: start.file, rank: rank as Rank };
        if (!board.getPieceAt(pos)) {
          return pos;
        }
      }
    }

    return null;
  }

  private getInitialPositions(type: PieceType, color: PieceColor): Position[] {
    const rank = color === 'white' ? 1 : 8;
    const pawnRank = color === 'white' ? 2 : 7;

    switch (type) {
      case 'rook':
        return [
          { file: 'a', rank: rank as Rank },
          { file: 'h', rank: rank as Rank }
        ];
      case 'knight':
        return [
          { file: 'b', rank: rank as Rank },
          { file: 'g', rank: rank as Rank }
        ];
      case 'bishop':
        return [
          { file: 'c', rank: rank as Rank },
          { file: 'f', rank: rank as Rank }
        ];
      case 'queen':
        return [{ file: 'd', rank: rank as Rank }];
      case 'king':
        return [{ file: 'e', rank: rank as Rank }];
      case 'pawn': {
        const positions: Position[] = [];
        for (let file = 1; file <= 8; file++) {
          positions.push({
            file: PositionUtils.numberToFile(file),
            rank: pawnRank as Rank
          });
        }
        return positions;
      }
      default:
        return [];
    }
  }
}
