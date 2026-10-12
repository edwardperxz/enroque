/**
 * Piece-square tables for positional evaluation.
 * 8x8 arrays where [rank][file] (rank 0 = rank 1, file 0 = file a).
 * Positive values = good for that piece in that square.
 * Values are in centipawns.
 */

export const PAWN_TABLE: number[][] = [
  //  a   b   c   d   e   f   g   h (rank 1 - back rank for white)
  [0,  0,  0,  0,  0,  0,  0,  0], // rank 1
  [0,  0,  0,  0,  0,  0,  0,  0], // rank 2
  [0,  0, 10, 15, 15, 10,  0,  0], // rank 3
  [0,  0,  5, 10, 10,  5,  0,  0], // rank 4
  [0,  0,  0,  5,  5,  0,  0,  0], // rank 5
  [0,  0,  0,  0,  0,  0,  0,  0], // rank 6
  [0,  0,  0,  0,  0,  0,  0,  0], // rank 7
  [0,  0,  0,  0,  0,  0,  0,  0], // rank 8
];

export const KNIGHT_TABLE: number[][] = [
  [-50, -40, -30, -30, -30, -30, -40, -50], // rank 1
  [-40, -20,  0,  0,  0,  0, -20, -40],     // rank 2
  [-30,   0, 15, 20, 20, 15,   0, -30],     // rank 3
  [-30,   5, 15, 25, 25, 15,   5, -30],     // rank 4
  [-30,   0, 15, 25, 25, 15,   0, -30],     // rank 5
  [-30,   5, 10, 15, 15, 10,   5, -30],     // rank 6
  [-40, -20,  0,  5,  5,  0, -20, -40],     // rank 7
  [-50, -40, -30, -30, -30, -30, -40, -50], // rank 8
];

export const BISHOP_TABLE: number[][] = [
  [-20, -10, -10, -10, -10, -10, -10, -20], // rank 1
  [-10,   0,   0,   0,   0,   0,   0, -10], // rank 2
  [-10,   0,  10,  15,  15,  10,   0, -10], // rank 3
  [-10,   5,  15,  20,  20,  15,   5, -10], // rank 4
  [-10,   0,  15,  20,  20,  15,   0, -10], // rank 5
  [-10,  10,  10,  10,  10,  10,  10, -10], // rank 6
  [-10,   5,   0,   0,   0,   0,   5, -10], // rank 7
  [-20, -10, -10, -10, -10, -10, -10, -20], // rank 8
];

export const ROOK_TABLE: number[][] = [
  [0,  0,  0,  0,  0,  0,  0,  0], // rank 1
  [5, 10, 10, 10, 10, 10, 10,  5], // rank 2
  [-5,  0,  0,  0,  0,  0,  0, -5], // rank 3
  [-5,  0,  0,  0,  0,  0,  0, -5], // rank 4
  [-5,  0,  0,  0,  0,  0,  0, -5], // rank 5
  [-5,  0,  0,  0,  0,  0,  0, -5], // rank 6
  [-5,  0,  0,  0,  0,  0,  0, -5], // rank 7
  [0,  0,  0,  5,  5,  0,  0,  0], // rank 8
];

export const QUEEN_TABLE: number[][] = [
  [-20, -10, -10, -5, -5, -10, -10, -20], // rank 1
  [-10,   0,   0,  0,  0,   0,   0, -10], // rank 2
  [-10,   0,   5,  5,  5,   5,   0, -10], // rank 3
  [ -5,   0,   5,  5,  5,   5,   0,  -5], // rank 4
  [  0,   0,   5,  5,  5,   5,   0,  -5], // rank 5
  [-10,   5,   5,  5,  5,   5,   0, -10], // rank 6
  [-10,   0,   5,  0,  0,   0,   0, -10], // rank 7
  [-20, -10, -10, -5, -5, -10, -10, -20], // rank 8
];

// King middlegame table
export const KING_TABLE_MG: number[][] = [
  [-30, -40, -40, -50, -50, -40, -40, -30], // rank 1
  [-30, -40, -40, -50, -50, -40, -40, -30], // rank 2
  [-30, -40, -40, -50, -50, -40, -40, -30], // rank 3
  [-30, -40, -40, -50, -50, -40, -40, -30], // rank 4
  [-20, -30, -30, -40, -40, -30, -30, -20], // rank 5
  [-10, -20, -20, -20, -20, -20, -20, -10], // rank 6
  [ 20,  30,  10,   0,   0,  10,  30,  20], // rank 7
  [ 20,  30,  10,   0,   0,  10,  30,  20], // rank 8
];

// King endgame table (centralization is good in endgame)
export const KING_TABLE_EG: number[][] = [
  [-50, -40, -30, -20, -20, -30, -40, -50], // rank 1
  [-30, -20, -10,   0,   0, -10, -20, -30], // rank 2
  [-30, -10,   0,  10,  10,   0, -10, -30], // rank 3
  [-20,   0,  10,  20,  20,  10,   0, -20], // rank 4
  [-10,   0,  10,  20,  20,  10,   0, -10], // rank 5
  [-30, -10,   0,  10,  10,   0, -10, -30], // rank 6
  [-30, -20, -10,   0,   0, -10, -20, -30], // rank 7
  [-50, -40, -30, -20, -20, -30, -40, -50], // rank 8
];

/**
 * Get the piece-square table for a given piece type.
 * @param type Piece type
 * @param isEndgame Whether this is an endgame position
 */
export function getPieceSquareTable(
  type: string,
  isEndgame: boolean = false
): number[][] | null {
  switch (type) {
    case 'pawn': return PAWN_TABLE;
    case 'knight': return KNIGHT_TABLE;
    case 'bishop': return BISHOP_TABLE;
    case 'rook': return ROOK_TABLE;
    case 'queen': return QUEEN_TABLE;
    case 'king': return isEndgame ? KING_TABLE_EG : KING_TABLE_MG;
    default: return null;
  }
}

/**
 * Get positional value for a piece at a given square.
 * For black pieces, the table is mirrored (rank is flipped).
 * @param type Piece type
 * @param file File (1-8, a=1, h=8)
 * @param rank Rank (1-8)
 * @param color Piece color
 * @param isEndgame Whether this is an endgame
 */
export function getPositionalValue(
  type: string,
  file: number,
  rank: number,
  color: 'white' | 'black',
  isEndgame: boolean = false
): number {
  const table = getPieceSquareTable(type, isEndgame);
  if (!table) return 0;

  // Convert to 0-indexed: file 0=a, rank 0=rank 1
  const fileIdx = file - 1;
  const rankIdx = rank - 1;

  if (color === 'white') {
    return table[rankIdx]?.[fileIdx] || 0;
  } else {
    // Mirror for black: flip the rank
    const mirroredRankIdx = 7 - rankIdx;
    return table[mirroredRankIdx]?.[fileIdx] || 0;
  }
}
