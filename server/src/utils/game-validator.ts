/**
 * Validador de movimientos de ajedrez para el servidor.
 *
 * Reconstruye el tablero desde el boardState JSON y valida movimientos
 * usando las mismas reglas que el MoveValidator del frontend.
 */

import logger from './logger.js';

// ─── Tipos ────────────────────────────────────────────────────────────────────
export type File = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h';
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
export type PieceColor = 'white' | 'black';
export type PieceType = 'king' | 'queen' | 'rook' | 'bishop' | 'knight' | 'pawn';

export interface Position {
  file: File;
  rank: Rank;
}

export interface Piece {
  type: PieceType;
  color: PieceColor;
  position: Position | null;
  hasMoved: boolean;
}

type PiecesJSON = Record<string, { type: PieceType; color: PieceColor; hasMoved: boolean; position: Position }>;

/**
 * Dos formatos conviven en boardState: el inicial del servidor ({ pieces }) y el estado
 * completo que envía el cliente al jugar ({ board: { pieces }, players, ... }).
 */
export interface BoardState {
  pieces?: PiecesJSON;
  board?: { pieces?: PiecesJSON };
  flipped?: boolean;
}

export interface MoveData {
  from: string; // "e2"
  to: string;   // "e4"
  pieceType?: string;
  captured?: string;
}

export interface ValidationResult {
  valid: boolean;
  reason?: string;
}

// ─── Utilidades de posición ───────────────────────────────────────────────────
function fileToNumber(file: File): number {
  return file.charCodeAt(0) - 'a'.charCodeAt(0) + 1;
}

function numberToFile(num: number): File {
  return String.fromCharCode('a'.charCodeAt(0) + num - 1) as File;
}

function posKey(pos: Position): string {
  return `${pos.file}-${pos.rank}`;
}

function parsePos(s: string): Position | null {
  if (s.length < 2) return null;
  const file = s[0] as File;
  const rank = parseInt(s[1]) as Rank;
  if (file < 'a' || file > 'h' || rank < 1 || rank > 8) return null;
  return { file, rank };
}

// ─── Tablero ──────────────────────────────────────────────────────────────────
class ServerBoard {
  pieces: Map<string, Piece> = new Map();

  static fromJSON(state: BoardState): ServerBoard {
    const board = new ServerBoard();
    const pieces = state.pieces ?? state.board?.pieces;
    if (!pieces) throw new Error('boardState sin piezas');
    for (const [key, pData] of Object.entries(pieces)) {
      const piece: Piece = {
        type: pData.type,
        color: pData.color,
        position: pData.position ? { ...pData.position } : null,
        hasMoved: pData.hasMoved ?? false,
      };
      board.pieces.set(key, piece);
    }
    return board;
  }

  getPieceAt(pos: Position): Piece | undefined {
    return this.pieces.get(posKey(pos));
  }

  removePiece(pos: Position): void {
    this.pieces.delete(posKey(pos));
  }

  setPiece(piece: Piece, pos: Position): void {
    piece.position = pos;
    this.pieces.set(posKey(pos), piece);
  }
}

// ─── Validador de movimientos ─────────────────────────────────────────────────
function checkPathClear(board: ServerBoard, from: Position, to: Position): boolean {
  const fileStep = Math.sign(fileToNumber(to.file) - fileToNumber(from.file));
  const rankStep = Math.sign(to.rank - from.rank);
  let cf = fileToNumber(from.file) + fileStep;
  let cr = from.rank + rankStep;

  while (cf !== fileToNumber(to.file) || cr !== to.rank) {
    if (board.getPieceAt({ file: numberToFile(cf), rank: cr as Rank })) return false;
    cf += fileStep;
    cr += rankStep;
  }
  return true;
}

function isSquareAttackedBy(board: ServerBoard, pos: Position, byColor: PieceColor): boolean {
  for (const [, attacker] of board.pieces) {
    if (attacker.color !== byColor || !attacker.position) continue;
    const fd = Math.abs(fileToNumber(pos.file) - fileToNumber(attacker.position.file));
    const rd = Math.abs(pos.rank - attacker.position.rank);

    switch (attacker.type) {
      case 'pawn': {
        const dir = attacker.color === 'white' ? 1 : -1;
        if (fd === 1 && pos.rank === attacker.position.rank + dir) return true;
        break;
      }
      case 'knight':
        if ((fd === 2 && rd === 1) || (fd === 1 && rd === 2)) return true;
        break;
      case 'bishop':
        if (fd === rd && fd > 0 && checkPathClear(board, attacker.position, pos)) return true;
        break;
      case 'rook':
        if ((fd === 0 || rd === 0) && (fd + rd > 0) && checkPathClear(board, attacker.position, pos)) return true;
        break;
      case 'queen':
        if ((fd === 0 || rd === 0 || fd === rd) && (fd + rd > 0) && checkPathClear(board, attacker.position, pos)) return true;
        break;
      case 'king':
        if (fd <= 1 && rd <= 1 && (fd + rd > 0)) return true;
        break;
    }
  }
  return false;
}

function findKing(board: ServerBoard, color: PieceColor): Position | null {
  for (const [, piece] of board.pieces) {
    if (piece.type === 'king' && piece.color === color && piece.position) return piece.position;
  }
  return null;
}

function isKingInCheck(board: ServerBoard, color: PieceColor): boolean {
  const kingPos = findKing(board, color);
  if (!kingPos) return false;
  const enemy: PieceColor = color === 'white' ? 'black' : 'white';
  return isSquareAttackedBy(board, kingPos, enemy);
}

function simulatesMoveLeavesKingInCheck(
  board: ServerBoard, from: Position, to: Position, color: PieceColor
): boolean {
  const simBoard = new ServerBoard();
  for (const [key, piece] of board.pieces) {
    simBoard.pieces.set(key, { ...piece, position: piece.position ? { ...piece.position } : null });
  }
  const piece = simBoard.getPieceAt(from);
  if (!piece) return true;
  simBoard.removePiece(to);
  simBoard.removePiece(from);
  simBoard.setPiece(piece, to);
  return isKingInCheck(simBoard, color);
}

function validatePieceMove(
  board: ServerBoard, piece: Piece, from: Position, to: Position, isCapture: boolean
): boolean {
  const fd = Math.abs(fileToNumber(to.file) - fileToNumber(from.file));
  const rd = Math.abs(to.rank - from.rank);

  switch (piece.type) {
    case 'pawn': {
      const dir = piece.color === 'white' ? 1 : -1;
      const rankDiff = to.rank - from.rank;
      // Avance normal
      if (fd === 0 && rankDiff === dir) return !board.getPieceAt(to);
      // Salto doble
      if (fd === 0 && rankDiff === 2 * dir && !piece.hasMoved) {
        const mid: Position = { file: from.file, rank: (from.rank + dir) as Rank };
        return !board.getPieceAt(mid) && !board.getPieceAt(to);
      }
      // Captura diagonal
      if (fd === 1 && rankDiff === dir) return isCapture;
      return false;
    }
    case 'rook':
      if (fd === 0 || rd === 0) return checkPathClear(board, from, to);
      return false;
    case 'knight':
      return (fd === 2 && rd === 1) || (fd === 1 && rd === 2);
    case 'bishop':
      if (fd === rd && fd > 0) return checkPathClear(board, from, to);
      return false;
    case 'queen':
      if (fd === 0 || rd === 0 || fd === rd) return checkPathClear(board, from, to);
      return false;
    case 'king':
      if (fd <= 1 && rd <= 1) return true;
      // Enroque simplificado
      if (rd === 0 && fd === 2) return true;
      return false;
    default:
      return false;
  }
}

/**
 * ¿Tiene `color` alguna jugada que deje a su rey fuera de jaque? Se usa para la
 * regla del rey con turnos extra (sin enroques: no se enroca estando en jaque).
 */
function hasSafeMove(board: ServerBoard, color: PieceColor): boolean {
  for (const [, piece] of board.pieces) {
    if (piece.color !== color || !piece.position) continue;
    const from = piece.position;
    for (let f = 1; f <= 8; f++) {
      for (let r = 1; r <= 8; r++) {
        const to: Position = { file: numberToFile(f), rank: r as Rank };
        if (to.file === from.file && to.rank === from.rank) continue;
        const target = board.getPieceAt(to);
        if (target && target.color === color) continue;
        if (piece.type === 'king' && target?.type === 'king') continue;
        if (piece.type === 'king' && Math.abs(fileToNumber(to.file) - fileToNumber(from.file)) === 2) continue;
        if (!validatePieceMove(board, piece, from, to, !!target)) continue;
        if (!simulatesMoveLeavesKingInCheck(board, from, to, color)) return true;
      }
    }
  }
  return false;
}

/** Tablero con el movimiento aplicado (copia). */
function applyMoveCopy(board: ServerBoard, from: Position, to: Position): ServerBoard {
  const simBoard = new ServerBoard();
  for (const [key, piece] of board.pieces) {
    simBoard.pieces.set(key, { ...piece, position: piece.position ? { ...piece.position } : null });
  }
  const piece = simBoard.getPieceAt(from)!;
  simBoard.removePiece(to);
  simBoard.removePiece(from);
  simBoard.setPiece({ ...piece, hasMoved: true }, to);
  return simBoard;
}

// ─── API pública ──────────────────────────────────────────────────────────────

/**
 * Valida que un movimiento de ajedrez sea legal dado el estado del tablero.
 *
 * @param boardStateJSON - El JSON del tablero actual (de la DB)
 * @param move - Datos del movimiento (from, to, pieceType, captured)
 * @param playerColor - Color del jugador que mueve ('WHITE' o 'BLACK')
 */
export function validateChessMove(
  boardStateJSON: string,
  move: MoveData,
  playerColor: string,
  movesRemaining?: number
): ValidationResult {
  try {
    const boardState: BoardState = JSON.parse(boardStateJSON);

    // Reconstruir tablero
    const board = ServerBoard.fromJSON(boardState);

    // Parsear posiciones
    const from = parsePos(move.from);
    const to = parsePos(move.to);
    if (!from || !to) return { valid: false, reason: 'Posición inválida' };

    // Verificar pieza en origen
    const piece = board.getPieceAt(from);
    if (!piece) return { valid: false, reason: 'No hay pieza en la posición origen' };

    // Verificar color de la pieza
    const expectedColor = playerColor.toLowerCase() as PieceColor;
    if (piece.color !== expectedColor) {
      return { valid: false, reason: 'La pieza no es de tu color' };
    }

    // Verificar que no capture su propia pieza
    const targetPiece = board.getPieceAt(to);
    if (targetPiece && targetPiece.color === expectedColor) {
      return { valid: false, reason: 'No puedes capturar tus propias piezas' };
    }

    const isCapture = !!targetPiece;

    // Los reyes nunca se capturan entre sí (igual que MoveValidator).
    if (piece.type === 'king' && targetPiece?.type === 'king') {
      return { valid: false, reason: 'Un rey no puede capturar al otro rey' };
    }

    // Validar movimiento según tipo de pieza
    if (!validatePieceMove(board, piece, from, to, isCapture)) {
      return { valid: false, reason: `Movimiento de ${piece.type} inválido` };
    }

    // Verificar que no deje al propio rey en jaque
    if (simulatesMoveLeavesKingInCheck(board, from, to, expectedColor)) {
      // Rey con turnos extra: con dos o más movimientos puede capturar una pieza
      // defendida si con la jugada siguiente puede ponerse a salvo (igual que
      // MoveValidator en el cliente).
      const kingEscapes =
        piece.type === 'king' &&
        isCapture &&
        (movesRemaining ?? 1) >= 2 &&
        hasSafeMove(applyMoveCopy(board, from, to), expectedColor);
      if (!kingEscapes) {
        return { valid: false, reason: 'No puedes dejar a tu rey en jaque' };
      }
    }

    return { valid: true };
  } catch (error) {
    logger.error('Error validating chess move:', error);
    return { valid: false, reason: 'Error interno de validación' };
  }
}

/**
 * Verifica que un jugador pertenezca a una partida.
 */
export function validatePlayerInGame(
  playerColor: string,
  room: { player1UserId?: string | null; player2UserId?: string | null; player1Id?: string; player2Id?: string | null },
  userId?: string
): boolean {
  if (!userId) return true; // Anónimos (compatibilidad)

  // Verificar que el userId del jugador coincida con alguno de los jugadores de la sala
  if (room.player1UserId && room.player1UserId === userId) return true;
  if (room.player2UserId && room.player2UserId === userId) return true;

  // Si no hay userIds asignados (sala anónima), permitir
  if (!room.player1UserId && !room.player2UserId) return true;

  return false;
}
