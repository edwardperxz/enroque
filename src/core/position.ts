// Tipos de coordenadas del tablero
export type File = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

// Constantes de tablero
const BOARD_MIN_FILE = 'a';
const BOARD_MAX_FILE = 'h';
const BOARD_MIN_RANK = 1;
const BOARD_MAX_RANK = 8;
const BOARD_FLIP_OFFSET = 9;

export interface Position {
  file: File;
  rank: Rank;
}

export class PositionUtils {
  static fileToNumber(file: File): number {
    return file.charCodeAt(0) - BOARD_MIN_FILE.charCodeAt(0) + 1;
  }

  static numberToFile(num: number): File {
    return String.fromCharCode(BOARD_MIN_FILE.charCodeAt(0) + num - 1) as File;
  }

  static isValid(pos: Position): boolean {
    return pos.file >= BOARD_MIN_FILE && pos.file <= BOARD_MAX_FILE &&
           pos.rank >= BOARD_MIN_RANK && pos.rank <= BOARD_MAX_RANK;
  }

  static equals(a: Position, b: Position): boolean {
    return a.file === b.file && a.rank === b.rank;
  }

  static flipPosition(pos: Position): Position {
    // Voltear posición: a1 <-> h8, b3 <-> g6, etc.
    const flippedFile = BOARD_FLIP_OFFSET - PositionUtils.fileToNumber(pos.file);
    const flippedRank = BOARD_FLIP_OFFSET - pos.rank;
    return {
      file: PositionUtils.numberToFile(flippedFile),
      rank: flippedRank as Rank
    };
  }
}
