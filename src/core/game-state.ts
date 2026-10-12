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

export interface MoveRecord {
  player: PlayerColor;
  card: GameCard;
  from: string;
  to: string;
  piece: string;
  captured?: string;
  quality: MoveQuality;
  turnNumber: number;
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
