import { ChessBoard } from './board';
import { GameCard, GameCardFactory } from '../cards/card';
import { CaptureTracker } from '../game/capture-tracker';
import { GameDeck } from '../cards/deck';
import { EnPassantState } from '../chess/move-validator';

export type PlayerColor = 'white' | 'black';
export type GamePhase = 'playing' | 'finished' | 'draw' | 'king-captured';

/** Quién está en jaque (si nadie, null). */
export type CheckState = { color: PlayerColor } | null;

/** El color contrario. Se usa tanto para el turno como para el Reverse. */
export const oppositeColor = (color: PlayerColor): PlayerColor =>
  color === 'white' ? 'black' : 'white';

export type MoveQuality = 'book' | 'good' | 'regular' | 'mistake';

/**
 * Tipo de entrada del historial. ENROQUE no es ajedrez común: además de mover
 * piezas, las cartas especiales son jugadas con efecto propio.
 *  - move:    movimiento de una pieza.
 *  - reverse: cambio de bando (afecta a los dos jugadores).
 *  - skip:    quien la saca pierde el turno.
 *  - restore: +2, vuelven al tablero piezas perdidas.
 *  - rescue:  el Wild guardado revive al rey y elimina a la pieza que lo capturó.
 */
export type MoveKind = 'move' | 'reverse' | 'skip' | 'restore' | 'rescue';

export interface MoveRecord {
  /** Ausente en partidas antiguas: equivale a 'move'. */
  kind?: MoveKind;
  /** Ejército que jugaba en ese momento (en reverse, el que tenía antes del cambio). */
  player: PlayerColor;
  card: GameCard;
  from: string;
  to: string;
  piece: string;
  captured?: string;
  quality: MoveQuality;
  turnNumber: number;
  /** +2: piezas devueltas al tablero y su casilla. */
  restored?: { type: string; color: PlayerColor; square: string }[];
  /** Reverse: ejército que pasa a controlar quien sacó la carta. */
  army?: PlayerColor;
}

export interface Player {
  color: PlayerColor;
  savedWild: GameCard | null;  // Wild guardado (máximo 1)
}

export interface KingCaptureState {
  capturedKing: {
    color: PlayerColor;
    position: { file: string; rank: number };
    capturedBy: { file: string; rank: number };
    capturedByPiece: string;
  };
  awaitingRescue: boolean;
}

export interface GameState {
  board: ChessBoard;
  players: Map<PlayerColor, Player>;
  currentPlayer: PlayerColor;
  phase: GamePhase;
  currentCard: GameCard | null;
  movesRemaining: number;
  captureTracker: CaptureTracker;
  deck: GameDeck;
  moveHistory: MoveRecord[];
  turnNumber: number;
  winner: PlayerColor | null;
  kingCaptureState: KingCaptureState | null;
  enPassant: EnPassantState | null;
  /** Quién está en jaque (null = nadie). */
  check: CheckState;
  /**
   * El Reverse intercambia los bandos: cuando está activo, quien empezó con
   * blancas manda sobre las negras y viceversa. Las piezas no cambian de color,
   * cambia de dueño el ejército entero (con su escudo y sus piezas comidas).
   */
  colorSwapped: boolean;
  /**
   * +2 en curso: el jugador elige, una a una, en qué casilla libre de sus dos
   * primeras filas reaparece cada pieza. Las piezas siguen en el CaptureTracker
   * hasta colocarlas. null/ausente = no hay colocación pendiente.
   */
  pendingRestore?: PendingRestore | null;
}

export interface PendingRestore {
  /** Ejército cuyas piezas vuelven (el que controla quien sacó el +2). */
  color: PlayerColor;
  /** Piezas que faltan por colocar. */
  remaining: number;
  /** Las ya colocadas en este +2, en orden. */
  placed: { type: string; color: PlayerColor; square: string }[];
}

export class GameManager {
  private state: GameState;

  constructor() {
    this.state = this.initializeGame();
  }

  private initializeGame(): GameState {
    const board = new ChessBoard();
    board.setupInitialBoard();

    const deck = new GameDeck();
    const captureTracker = new CaptureTracker();

    return {
      board,
      players: new Map([
        ['white', { color: 'white', savedWild: GameCardFactory.createWild(2) }],
        ['black', { color: 'black', savedWild: GameCardFactory.createWild(3) }]
      ]),
      currentPlayer: 'white',
      phase: 'playing',
      currentCard: null,
      movesRemaining: 0,
      captureTracker,
      deck,
      moveHistory: [],
      turnNumber: 1,
      winner: null,
      kingCaptureState: null,
      enPassant: null,
      check: null,
      colorSwapped: false
    };
  }

  getState(): GameState {
    return this.state;
  }

  resetGame(): void {
    this.state = this.initializeGame();
  }
}
