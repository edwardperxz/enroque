/**
 * Opening book for ENROQUE AI.
 * Contains common openings as a set of recommended first moves.
 * Maps position patterns to recommended moves.
 */

export interface OpeningEntry {
  /** Key identifying the opening (e.g., 'e4', 'd4') */
  name: string;
  /** Recommended first move */
  move: { from: string; to: string };
  /** Color this opening is for */
  color: 'white' | 'black';
  /** Priority (higher = more recommended) */
  priority: number;
}

// White openings
const WHITE_OPENINGS: OpeningEntry[] = [
  {
    name: "King's Pawn (e4)",
    move: { from: 'e2', to: 'e4' },
    color: 'white',
    priority: 10
  },
  {
    name: "Queen's Pawn (d4)",
    move: { from: 'd2', to: 'd4' },
    color: 'white',
    priority: 9
  },
  {
    name: "English Opening (c4)",
    move: { from: 'c2', to: 'c4' },
    color: 'white',
    priority: 8
  },
  {
    name: "Knight f3",
    move: { from: 'g1', to: 'f3' },
    color: 'white',
    priority: 8
  },
  {
    name: "Bishop c4",
    move: { from: 'f1', to: 'c4' },
    color: 'white',
    priority: 7
  },
  {
    name: "Bishop b5 (Ruy Lopez setup)",
    move: { from: 'f1', to: 'b5' },
    color: 'white',
    priority: 7
  },
  {
    name: "Knight c3",
    move: { from: 'b1', to: 'c3' },
    color: 'white',
    priority: 7
  },
  {
    name: "Bishop f4",
    move: { from: 'c1', to: 'f4' },
    color: 'white',
    priority: 6
  },
  {
    name: "Bishop g5",
    move: { from: 'c1', to: 'g5' },
    color: 'white',
    priority: 6
  },
  {
    name: "Queenside pawn b3",
    move: { from: 'b2', to: 'b3' },
    color: 'white',
    priority: 5
  }
];

// Black responses to common white moves
const BLACK_OPENINGS: OpeningEntry[] = [
  {
    name: "e5 Response",
    move: { from: 'e7', to: 'e5' },
    color: 'black',
    priority: 10
  },
  {
    name: "c5 Sicilian Defense",
    move: { from: 'c7', to: 'c5' },
    color: 'black',
    priority: 9
  },
  {
    name: "e6 French Defense",
    move: { from: 'e7', to: 'e6' },
    color: 'black',
    priority: 8
  },
  {
    name: "c6 Caro-Kann",
    move: { from: 'c7', to: 'c6' },
    color: 'black',
    priority: 8
  },
  {
    name: "Knight f6",
    move: { from: 'g8', to: 'f6' },
    color: 'black',
    priority: 8
  },
  {
    name: "c5 against d4",
    move: { from: 'c7', to: 'c5' },
    color: 'black',
    priority: 8
  },
  {
    name: "d5 against d4",
    move: { from: 'd7', to: 'd5' },
    color: 'black',
    priority: 8
  },
  {
    name: "Knight c6",
    move: { from: 'b8', to: 'c6' },
    color: 'black',
    priority: 7
  },
  {
    name: "Bishop f5",
    move: { from: 'c8', to: 'f5' },
    color: 'black',
    priority: 6
  },
  {
    name: "Bishop g4",
    move: { from: 'c8', to: 'g4' },
    color: 'black',
    priority: 6
  }
];

/**
 * Get a recommended opening move for the current position.
 */
export function getOpeningBookMove(
  gameState: any,
  aiColor: 'white' | 'black'
): { from: string; to: string } | null {
  const openings = aiColor === 'white' ? WHITE_OPENINGS : BLACK_OPENINGS;

  // Try to find a valid opening move
  for (const opening of openings) {
    const fromPos = parseSquare(opening.move.from);
    const toPos = parseSquare(opening.move.to);
    if (!fromPos || !toPos) continue;

    const piece = gameState.board.getPieceAt(fromPos);
    if (!piece) continue;
    if (piece.color !== aiColor) continue;
    if (piece.type === 'king') continue; // Avoid moving king early

    return { from: opening.move.from, to: opening.move.to };
  }

  return null;
}

function parseSquare(sq: string): { file: string; rank: number } | null {
  if (!sq || sq.length < 2) return null;
  const file = sq[0];
  const rank = parseInt(sq.slice(1));
  if (file < 'a' || file > 'h' || !(rank >= 1 && rank <= 8)) return null;
  return { file, rank };
}

/**
 * All known openings as a combined list.
 */
export const ALL_OPENINGS = [...WHITE_OPENINGS, ...BLACK_OPENINGS];
