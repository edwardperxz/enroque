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
   * Filas donde puede reaparecer una pieza revivida con +2: las dos primeras
   * de su bando. Un peón no puede volver a la primera fila, solo a la segunda.
   */
  static restoreRanks(color: PieceColor, type?: PieceType): Rank[] {
    if (type === 'pawn') return color === 'white' ? [2] : [7];
    return color === 'white' ? [1, 2] : [8, 7];
  }

  /** Casillas libres donde puede revivir una pieza `type` de `color` (sin tipo: las dos filas). */
  static getRestoreSquares(color: PieceColor, board: ChessBoard, type?: PieceType): Position[] {
    // Alfil: si ya queda un alfil propio en casillas de un color, el revivido
    // debe ir al color contrario (siempre uno en claras y otro en oscuras).
    const blockedParities = type === 'bishop' ? CaptureTracker.bishopParities(color, board) : new Set<number>();
    const allowAny = blockedParities.size >= 2;
    const squares: Position[] = [];
    for (const rank of CaptureTracker.restoreRanks(color, type)) {
      for (let file = 1; file <= 8; file++) {
        const pos: Position = { file: PositionUtils.numberToFile(file), rank };
        if (board.getPieceAt(pos)) continue;
        if (!allowAny && blockedParities.has((file + rank) % 2)) continue;
        squares.push(pos);
      }
    }
    return squares;
  }

  /** Paridades ((columna+fila)%2) de las casillas ocupadas por alfiles propios en el tablero. */
  private static bishopParities(color: PieceColor, board: ChessBoard): Set<number> {
    const parities = new Set<number>();
    for (let rank = 1; rank <= 8; rank++) {
      for (let file = 1; file <= 8; file++) {
        const p = board.getPieceAt({ file: PositionUtils.numberToFile(file), rank: rank as Rank });
        if (p && p.type === 'bishop' && p.color === color) parities.add((file + rank) % 2);
      }
    }
    return parities;
  }

  /** Casillas libres donde puede revivir la próxima pieza del +2 (vacío si no hay ninguna). */
  getNextRestoreSquares(color: PieceColor, board: ChessBoard): Position[] {
    const type = this.peekNextRestore(color);
    return type ? CaptureTracker.getRestoreSquares(color, board, type) : [];
  }

  /** Próxima pieza que devolvería el +2 (la última comida); coronada, vuelve como peón. */
  peekNextRestore(color: PieceColor): PieceType | null {
    const captured = this.capturedPieces.get(color) || [];
    const piece = captured[captured.length - 1];
    if (!piece) return null;
    return piece.originalType && piece.originalType !== piece.type ? piece.originalType : piece.type;
  }

  /**
   * Revive la última pieza comida de `color` en `pos` (carta +2, colocación a
   * elección del jugador). `pos` debe ser una casilla libre de sus dos primeras
   * filas (la segunda si es un peón); si no lo es, no hace nada y devuelve null.
   */
  restoreOneAt(color: PieceColor, pos: Position, board: ChessBoard): Piece | null {
    const valid = this.getNextRestoreSquares(color, board)
      .some((p) => p.file === pos.file && p.rank === pos.rank);
    const captured = this.capturedPieces.get(color) || [];
    if (!valid || captured.length === 0) return null;

    const piece = captured.pop()!;
    this.capturedPieces.set(color, captured);
    const pieceToRestore = piece.originalType && piece.originalType !== piece.type
      ? { ...piece, type: piece.originalType }
      : piece;
    pieceToRestore.position = { file: pos.file, rank: pos.rank };
    pieceToRestore.hasMoved = true;
    board.setPiece(pieceToRestore, pieceToRestore.position);
    return pieceToRestore;
  }

  /**
   * Revive las `count` piezas capturadas más recientes (carta +2) eligiendo la
   * casilla automáticamente (IA, simulaciones): su casilla inicial si está
   * libre y, si no, la libre más cercana dentro de sus dos primeras filas.
   * Si una pieza fue coronada, vuelve como peón (tipo original).
   * Si no queda hueco en esas filas, las que falten se quedan capturadas.
   */
  restorePieces(color: PieceColor, count: number, board: ChessBoard): Piece[] {
    const restored: Piece[] = [];
    while (restored.length < count) {
      const type = this.peekNextRestore(color);
      if (!type) break;
      const pos = CaptureTracker.chooseRestoreSquare(type, color, board);
      if (!pos) break;
      const piece = this.restoreOneAt(color, pos, board);
      if (!piece) break;
      restored.push(piece);
    }
    return restored;
  }

  /** Casilla automática para revivir: la inicial si está libre, si no la libre más cercana a ella. */
  static chooseRestoreSquare(type: PieceType, color: PieceColor, board: ChessBoard): Position | null {
    const free = CaptureTracker.getRestoreSquares(color, board, type);
    if (free.length === 0) return null;
    const homes = CaptureTracker.getInitialPositions(type, color);
    let best: Position | null = null;
    let bestDist = Infinity;
    for (const pos of free) {
      for (const home of homes) {
        const df = Math.abs(PositionUtils.fileToNumber(pos.file) - PositionUtils.fileToNumber(home.file));
        const dist = df + Math.abs(pos.rank - home.rank) * 0.5;
        if (dist < bestDist) {
          bestDist = dist;
          best = pos;
        }
      }
    }
    return best;
  }

  private static getInitialPositions(type: PieceType, color: PieceColor): Position[] {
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
