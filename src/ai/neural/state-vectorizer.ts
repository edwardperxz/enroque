/**
 * Vectorizador de estado del juego para ENROQUE
 * Convierte el estado completo del juego en un vector numérico para la red neuronal
 */

import { GameState, PlayerColor } from '../../core/game-state';
import { Piece, PieceType } from '../../core/piece';
import { Position } from '../../core/position';
import { MoveValidator } from '../../chess/move-validator';

/**
 * Dimensiones del vector de estado:
 * - Tablero: 64 casillas × 12 tipos de piezas (6 blancas + 6 negras) = 768
 * - Turno actual: 2 (blancas/negras)
 * - Movimientos restantes: 1 (normalizado)
 * - Carta actual: 5 (tipo de carta)
 * - ColorSwapped: 1
 * - En jaque: 2 (quién está en jaque)
 * - Wild guardado: 2 (quién tiene wild)
 * - Fase del juego: 4 (playing, finished, draw, king-captured)
 * - Piezas capturadas: 12 (6 por color)
 * - En passant disponible: 1
 * Total: ~798 dimensiones
 */

export interface StateVector {
  vector: number[];
  metadata: {
    validMoves: { from: Position; to: Position }[];
    moveIndices: number[];
  };
}

/**
 * Mapeo de tipos de piezas a índices
 */
const PIECE_TO_INDEX: Record<PieceType, number> = {
  pawn: 0,
  knight: 1,
  bishop: 2,
  rook: 3,
  queen: 4,
  king: 5
};

/**
 * Mapeo de colores a offsets
 */
const COLOR_OFFSET: Record<PlayerColor, number> = {
  white: 0,
  black: 6
};

/**
 * Mapeo de tipos de carta a índices
 */
const CARD_TYPE_TO_INDEX: Record<string, number> = {
  number: 0,
  reverse: 1,
  skip: 2,
  'draw-two': 3,
  wild: 4
};

/**
 * Convierte una posición a un índice lineal (0-63)
 */
export function positionToIndex(pos: Position): number {
  const file = pos.file.charCodeAt(0) - 'a'.charCodeAt(0);
  const rank = pos.rank - 1;
  return rank * 8 + file;
}

/**
 * Convierte un índice lineal a una posición
 */
export function indexToPosition(index: number): Position {
  const rank = Math.floor(index / 8) + 1;
  const file = String.fromCharCode('a'.charCodeAt(0) + (index % 8));
  return { file: file as Position['file'], rank: rank as Position['rank'] };
}

/**
 * Vectoriza el tablero (64 casillas × 12 tipos de piezas)
 */
function vectorizeBoard(gameState: GameState): number[] {
  const vector = new Array(64 * 12).fill(0);

  for (const [, piece] of gameState.board.pieces) {
    if (!piece.position) continue;

    const posIndex = positionToIndex(piece.position);
    const pieceIndex = PIECE_TO_INDEX[piece.type];
    const colorOffset = COLOR_OFFSET[piece.color];
    const vectorIndex = posIndex * 12 + colorOffset + pieceIndex;

    vector[vectorIndex] = 1;
  }

  return vector;
}

/**
 * Vectoriza información del turno y mecánicas de cartas
 */
function vectorizeTurnAndCards(gameState: GameState): number[] {
  const vector: number[] = [];

  // Turno actual (2 dimensiones: one-hot)
  vector.push(gameState.currentPlayer === 'white' ? 1 : 0);
  vector.push(gameState.currentPlayer === 'black' ? 1 : 0);

  // Movimientos restantes (normalizado a [0, 1])
  const maxMoves = 9; // Máximo de una carta number
  vector.push(Math.min(gameState.movesRemaining / maxMoves, 1));

  // Carta actual (5 dimensiones: one-hot por tipo)
  if (gameState.currentCard) {
    const cardTypeIndex = CARD_TYPE_TO_INDEX[gameState.currentCard.type];
    for (let i = 0; i < 5; i++) {
      vector.push(i === cardTypeIndex ? 1 : 0);
    }
    // Valor de la carta (normalizado)
    if (gameState.currentCard.type === 'number') {
      vector.push((gameState.currentCard.value || 0) / 9);
    } else {
      vector.push(0);
    }
  } else {
    // Sin carta (6 ceros)
    for (let i = 0; i < 6; i++) {
      vector.push(0);
    }
  }

  // ColorSwapped (Reverse)
  vector.push(gameState.colorSwapped ? 1 : 0);

  // En jaque (2 dimensiones: quién está en jaque)
  vector.push(gameState.check?.color === 'white' ? 1 : 0);
  vector.push(gameState.check?.color === 'black' ? 1 : 0);

  // Wild guardado (2 dimensiones: quién tiene wild)
  const whiteWild = gameState.players.get('white')?.savedWild ? 1 : 0;
  const blackWild = gameState.players.get('black')?.savedWild ? 1 : 0;
  vector.push(whiteWild);
  vector.push(blackWild);

  // Fase del juego (4 dimensiones: one-hot)
  const phases = ['playing', 'finished', 'draw', 'king-captured'];
  const phaseIndex = phases.indexOf(gameState.phase);
  for (let i = 0; i < 4; i++) {
    vector.push(i === phaseIndex ? 1 : 0);
  }

  // Número de turno (normalizado)
  vector.push(Math.min(gameState.turnNumber / 100, 1));

  return vector;
}

/**
 * Vectoriza piezas capturadas
 */
function vectorizeCapturedPieces(gameState: GameState): number[] {
  const vector = new Array(12).fill(0);

  const whiteCaptured = gameState.captureTracker.getCapturedPieces('white');
  const blackCaptured = gameState.captureTracker.getCapturedPieces('black');

  for (const piece of whiteCaptured) {
    const index = PIECE_TO_INDEX[piece.type];
    vector[index]++;
  }

  for (const piece of blackCaptured) {
    const index = PIECE_TO_INDEX[piece.type] + 6;
    vector[index]++;
  }

  return vector;
}

/**
 * Vectoriza estado de en passant
 */
function vectorizeEnPassant(gameState: GameState): number[] {
  const vector: number[] = [];

  if (gameState.enPassant) {
    vector.push(1); // En passant disponible
    const posIndex = positionToIndex(gameState.enPassant.target);
    vector.push(posIndex / 63); // Posición normalizada
  } else {
    vector.push(0);
    vector.push(0);
  }

  return vector;
}

/**
 * Vectoriza el estado completo del juego
 */
export function vectorizeGameState(gameState: GameState): number[] {
  const boardVector = vectorizeBoard(gameState);
  const turnAndCardsVector = vectorizeTurnAndCards(gameState);
  const capturedVector = vectorizeCapturedPieces(gameState);
  const enPassantVector = vectorizeEnPassant(gameState);

  return [
    ...boardVector,
    ...turnAndCardsVector,
    ...capturedVector,
    ...enPassantVector
  ];
}

/**
 * Obtiene todos los movimientos legales para el jugador actual
 */
export function getLegalMoves(gameState: GameState): { from: Position; to: Position }[] {
  const moves: { from: Position; to: Position }[] = [];
  const board = gameState.board;

  for (const [, piece] of board.pieces) {
    if (piece.color !== gameState.currentPlayer || !piece.position) continue;

    const validDestinations = getValidMovesForPiece(gameState, piece);
    for (const to of validDestinations) {
      moves.push({ from: piece.position, to });
    }
  }

  return moves;
}

/**
 * Obtiene movimientos válidos para una pieza específica
 */
function getValidMovesForPiece(gameState: GameState, piece: Piece): Position[] {
  // Reutilizar la lógica del validador de movimientos
  const validator = new MoveValidator();
  return validator.getValidMoves(gameState.board, piece, piece.position!, gameState.enPassant);
}

/**
 * Convierte un movimiento a un índice en el espacio de políticas
 * Usa una representación compacta: from (6 bits) + to (6 bits) = 12 bits = 4096 posibilidades
 */
export function moveToPolicyIndex(from: Position, to: Position): number {
  const fromIndex = positionToIndex(from);
  const toIndex = positionToIndex(to);
  return fromIndex * 64 + toIndex;
}

/**
 * Convierte un índice de política a un movimiento
 */
export function policyIndexToMove(index: number): { from: Position; to: Position } {
  const fromIndex = Math.floor(index / 64);
  const toIndex = index % 64;
  return {
    from: indexToPosition(fromIndex),
    to: indexToPosition(toIndex)
  };
}

/**
 * Crea un vector de política a partir de movimientos legales
 */
export function createPolicyVector(moves: { from: Position; to: Position }[]): number[] {
  const vector = new Array(4096).fill(0);
  for (const move of moves) {
    const index = moveToPolicyIndex(move.from, move.to);
    vector[index] = 1 / moves.length; // Distribución uniforme inicial
  }
  return vector;
}

/**
 * Tamaño total del vector de estado
 */
export function getStateVectorSize(): number {
  return 768 + 12 + 12 + 2 + 4; // board + turn/cards + captured + en passant
}
