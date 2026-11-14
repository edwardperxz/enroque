/**
 * Partidas reales que se quedaban bloqueadas: el juego no dejaba seguir y
 * tampoco declaraba el final. Se reproducen jugada a jugada con el motor real.
 *
 * Formato de cada jugada: 'e2-e4' (movimiento), '+2:white' (carta +2 que
 * saca ese ejército), '+2' (+2 sin piezas que recuperar), 'Skip', 'Reverse'
 * y 'Wild' (rescate del rey). Las cartas numéricas no quedan en el historial,
 * así que cada movimiento se aplica con el turno del color de la pieza.
 */
import { describe, it, expect } from 'vitest';
import { GameManager, GameState, PlayerColor } from '../core/game-state';
import { TurnManager } from '../game/turn-manager';
import { MoveValidator } from '../chess/move-validator';
import { GameCardFactory } from '../cards/card';
import { PieceFactory, PieceType } from '../core/piece';
import { Position } from '../core/position';
import { fromGameState, genLegal } from '../ai/engine/board';

const sq = (s: string): Position => ({ file: s[0] as Position['file'], rank: Number(s[1]) as Position['rank'] });

const PARTIDA_1 = [
  'e2-e4', 'd2-d3', 'd1-h5', 'h5-f7', 'f7-g8', 'e7-e6', 'b7-b5', 'g8-h8', '+2:black', '+2',
  'Reverse', 'g2-g4', 'd8-h4', '+2', 'h4-f2', 'f2-g1', 'g1-h1', 'h1-h2', 'c1-e3', 'h8-g7',
  'f8-g7', 'Skip', 'h2-c2', 'c2-b1', 'b1-a1', 'a1-a2', 'Skip', 'Skip', 'e3-h6', 'g7-h6',
  'h6-d2', 'a6-a3', 'a3-d3', 'e1-f2', 'b2-b3', 'a2-b3', 'd3-f3', 'f2-e2', 'e2-d2', 'f3-f1',
  'f1-d1', 'a7-a5', 'd2-e2', 'g4-g5', 'e2-f2', 'a8-a6', 'a6-d6', 'e4-e5', 'e5-d6', 'b3-d3',
  'd3-f1', 'f2-e3', 'd6-c7', 'b8-c6', 'b5-b4', 'b4-b3', 'b3-b2', 'b2-b1', 'g5-g6', 'g6-h7',
  'h7-g8', 'g8-f7', 'f7-e8', 'Wild',
  // 65: Reverse (se prueba aparte).
];

const PARTIDA_2 = [
  'Reverse', 'e7-e5', 'e2-e3', 'e5-e4', 'd8-h4', 'h4-f2', 'f2-e3', 'f8-b4', 'd1-e2', 'e2-e3',
  'e3-a7', 'a7-a8', 'e4-e3', 'e3-e2', 'e2-f1', 'b4-d2', 'g8-f6', 'e1-f1', 'c1-d2', 'e8-g8',
  'f8-e8', '+2:white', 'Skip', 'a8-b8', 'e8-e2', 'f6-e4', 'e2-f2', 'd7-d5', 'f1-e1', '+2:black',
  'b8-c8', 'c8-f8', 'f8-d8',
  // 34: g8-h8, el rey negro se metía en jaque (se prueba aparte).
];

function replay(moves: string[]): { state: GameState; tm: TurnManager } {
  const state = new GameManager().getState();
  const tm = new TurnManager();

  moves.forEach((entry, i) => {
    const label = `jugada ${i + 1} (${entry})`;
    if (entry.includes('-') && entry.length === 5) {
      const [from, to] = entry.split('-');
      const piece = state.board.getPieceAt(sq(from));
      expect(piece, `${label}: no hay pieza`).toBeDefined();
      state.currentPlayer = piece!.color;
      state.movesRemaining = 9;
      const result = tm.makeMove(state, sq(from), sq(to));
      expect(result.success, `${label}: ${result.reason}`).toBe(true);
      if (state.phase === 'playing') return;
      expect(state.phase, label).toBe('king-captured');
    } else if (entry.startsWith('+2:')) {
      state.currentPlayer = entry.slice(3) as PlayerColor;
      state.deck.setCards([GameCardFactory.createDrawTwo('blue')]);
      tm.startTurn(state);
    } else if (entry === 'Wild') {
      expect(tm.attemptKingRescue(state).success, label).toBe(true);
    }
    // Reverse, Skip y +2 sin piezas no cambian el tablero.
  });

  return { state, tm };
}

describe('Partida 1: Reverse hacia un ejército ahogado', () => {
  it('se reproduce entera hasta el rescate del rey', () => {
    const { state } = replay(PARTIDA_1);
    expect(state.phase).toBe('playing');
    // Rey blanco en e3 sin casillas libres y su único peón (c7) bloqueado.
    expect(MoveValidator.isKingInCheck(state.board, 'white')).toBe(false);
    expect(MoveValidator.hasLegalMoves(state.board, 'white', state.enPassant)).toBe(false);
  });

  it('el Reverse que da las blancas ahogadas termina en tablas en vez de bloquear', () => {
    const { state, tm } = replay(PARTIDA_1);
    state.currentPlayer = 'black';
    state.movesRemaining = 0;
    state.currentCard = null;
    state.deck.setCards([GameCardFactory.createReverse('red')]);

    tm.startTurn(state);

    expect(state.currentPlayer).toBe('white');
    expect(state.phase).toBe('draw');
    expect(state.movesRemaining).toBe(0);
  });
});

describe('Partida 2: el rey se metía en jaque por la fila', () => {
  it('f8-d8 ya es jaque mate y la partida termina', () => {
    const { state } = replay(PARTIDA_2.slice(0, -1));
    state.currentPlayer = 'white';
    state.movesRemaining = 1;
    const result = new TurnManager().makeMove(state, sq('f8'), sq('d8'));

    expect(result.success).toBe(true);
    expect(result.checkmate).toBe(true);
    expect(state.phase).toBe('finished');
    expect(state.winner).toBe('white');
  });

  it('Rg8-h8 ya no se acepta: el rey no tapa la línea de la dama', () => {
    const { state } = replay(PARTIDA_2.slice(0, -1));
    const tm = new TurnManager();
    state.currentPlayer = 'white';
    state.movesRemaining = 2;
    tm.makeMove(state, sq('f8'), sq('d8'));

    // Aunque se forzara seguir jugando, h8 sigue en la fila de la dama.
    state.phase = 'playing';
    state.currentPlayer = 'black';
    state.movesRemaining = 1;
    const kingMoves = tm.getValidMoves(state, sq('g8')).map((p) => `${p.file}${p.rank}`);
    expect(kingMoves).not.toContain('h8');
    expect(tm.makeMove(state, sq('g8'), sq('h8')).success).toBe(false);

    // El motor de la IA aplica la misma regla.
    const engine = fromGameState(state);
    expect(genLegal(engine, -1)).toHaveLength(0);
  });
});

function emptyGame(pieces: [PieceType, PlayerColor, string][]): { state: GameState; tm: TurnManager } {
  const state = new GameManager().getState();
  state.board.pieces.clear();
  for (const [type, color, at] of pieces) {
    const piece = PieceFactory.create(type, color, sq(at));
    piece.hasMoved = true;
    state.board.setPiece(piece, sq(at));
  }
  return { state, tm: new TurnManager() };
}

describe('El rey que captura estando en jaque', () => {
  it('puede capturar a la pieza que le da jaque si no está defendida', () => {
    const { state, tm } = emptyGame([
      ['king', 'white', 'e1'], ['queen', 'black', 'e2'], ['king', 'black', 'e8'],
    ]);
    state.currentPlayer = 'white';
    state.movesRemaining = 1;
    expect(MoveValidator.isKingInCheck(state.board, 'white')).toBe(true);

    expect(tm.getValidMoves(state, sq('e1')).map((p) => `${p.file}${p.rank}`)).toContain('e2');
    const result = tm.makeMove(state, sq('e1'), sq('e2'));
    expect(result.success).toBe(true);
    expect(result.captured?.type).toBe('queen');
  });

  it('no puede capturar una pieza defendida (quedaría en jaque)', () => {
    const { state, tm } = emptyGame([
      ['king', 'white', 'e1'], ['queen', 'black', 'e2'], ['rook', 'black', 'e7'], ['king', 'black', 'a8'],
    ]);
    state.currentPlayer = 'white';
    state.movesRemaining = 1;
    expect(tm.makeMove(state, sq('e1'), sq('e2')).success).toBe(false);
  });

  it('no puede capturar alejándose por la línea de una pieza larga', () => {
    // Torre en a1, rey en b1 y peón en c1: el rey «tapaba» a la torre.
    const { state, tm } = emptyGame([
      ['king', 'white', 'b1'], ['rook', 'black', 'a1'], ['pawn', 'black', 'c1'], ['king', 'black', 'h8'],
      ['pawn', 'white', 'a2'], ['pawn', 'white', 'b2'], ['pawn', 'white', 'c2'],
    ]);
    state.currentPlayer = 'white';
    state.movesRemaining = 1;
    expect(tm.makeMove(state, sq('b1'), sq('c1')).success).toBe(false);
    // En cambio, capturar a la torre (sin defensa) sí es legal.
    expect(tm.makeMove(state, sq('b1'), sq('a1')).success).toBe(true);
  });
});

describe('Rey con turnos extra (regla B)', () => {
  // Dama negra en e2 que da jaque, defendida por la torre de e7.
  const base: [PieceType, PlayerColor, string][] = [
    ['king', 'white', 'e1'], ['queen', 'black', 'e2'], ['rook', 'black', 'e7'], ['king', 'black', 'a8'],
  ];
  const moves = (tm: TurnManager, state: GameState, from: string) =>
    tm.getValidMoves(state, sq(from)).map((p) => `${p.file}${p.rank}`);

  it('con un solo movimiento no puede capturar una pieza defendida', () => {
    const { state, tm } = emptyGame(base);
    state.currentPlayer = 'white';
    state.movesRemaining = 1;
    expect(moves(tm, state, 'e1')).not.toContain('e2');
    expect(tm.makeMove(state, sq('e1'), sq('e2')).success).toBe(false);
  });

  it('con dos o más movimientos captura y la jugada siguiente debe ponerlo a salvo', () => {
    const { state, tm } = emptyGame(base);
    state.currentPlayer = 'white';
    state.movesRemaining = 2;
    expect(moves(tm, state, 'e1')).toContain('e2');

    const capture = tm.makeMove(state, sq('e1'), sq('e2'));
    expect(capture.success).toBe(true);
    expect(capture.captured?.type).toBe('queen');
    expect(state.currentPlayer).toBe('white');
    expect(MoveValidator.isKingInCheck(state.board, 'white')).toBe(true);

    // Quedarse en la columna de la torre no vale; salir de ella sí.
    expect(tm.makeMove(state, sq('e2'), sq('e3')).success).toBe(false);
    expect(tm.makeMove(state, sq('e2'), sq('d2')).success).toBe(true);
    expect(MoveValidator.isKingInCheck(state.board, 'white')).toBe(false);
    expect(state.currentPlayer).toBe('black');
  });

  it('no puede capturar si después no tendría escapatoria', () => {
    // Las torres de d8 y f8 cierran las columnas d y f: tras Rxe2 no hay salida.
    const { state, tm } = emptyGame([...base, ['rook', 'black', 'd8'], ['rook', 'black', 'f8']]);
    state.currentPlayer = 'white';
    state.movesRemaining = 3;
    expect(moves(tm, state, 'e1')).not.toContain('e2');
  });

  it('si esa era su única salida y no tiene turnos extra, es jaque mate', () => {
    const { state, tm } = emptyGame([...base, ['rook', 'black', 'd8'], ['rook', 'black', 'f8']]);
    state.currentPlayer = 'white';
    state.deck.setCards([GameCardFactory.createNumberCard('red', 3)]);
    tm.startTurn(state);
    expect(state.phase).toBe('finished');
    expect(state.winner).toBe('black');
  });

  it('una carta con varios movimientos salva al rey que solo podía capturar', () => {
    // Sin d8/f8 pero con el rey encerrado por sus peones: solo puede Rxe2 y escapar.
    const { state, tm } = emptyGame([
      ['king', 'white', 'e1'], ['pawn', 'white', 'd2'], ['pawn', 'white', 'f2'],
      ['queen', 'black', 'e2'], ['rook', 'black', 'e7'], ['bishop', 'black', 'b4'], ['king', 'black', 'a8'],
      ['rook', 'black', 'h1'],
    ]);
    state.currentPlayer = 'white';
    // Con 1 movimiento no hay salida (mate)...
    expect(MoveValidator.hasLegalMoves(state.board, 'white', null, 1)).toBe(false);
    // ...pero con 2 puede comerse la dama y escapar luego (Rxe2, Rf3 / Re3...).
    expect(MoveValidator.hasLegalMoves(state.board, 'white', null, 2)).toBe(true);
    state.deck.setCards([GameCardFactory.createNumberCard('red', 2)]);
    tm.startTurn(state);
    expect(state.phase).toBe('playing');
    expect(tm.makeMove(state, sq('e1'), sq('e2')).success).toBe(true);
  });

  it('el jaque que solo se salva con turnos extra no es mate hasta ver la carta', () => {
    const pieces: [PieceType, PlayerColor, string][] = [
      ['king', 'white', 'e1'], ['pawn', 'white', 'd2'], ['pawn', 'white', 'f2'],
      ['queen', 'black', 'e4'], ['rook', 'black', 'e7'], ['bishop', 'black', 'b4'], ['king', 'black', 'a8'],
      ['rook', 'black', 'h1'],
    ];
    // Qe4-e2+: el rey blanco solo se salva comiéndose la dama con 2+ movimientos.
    const { state, tm } = emptyGame(pieces);
    state.currentPlayer = 'black';
    state.movesRemaining = 1;
    const result = tm.makeMove(state, sq('e4'), sq('e2'));
    expect(result.check).toBe(true);
    expect(result.checkmate).toBe(false);
    expect(state.phase).toBe('playing');
    expect(state.currentPlayer).toBe('white');

    // Si la carta le da un solo movimiento, entonces sí es mate.
    state.deck.setCards([GameCardFactory.createNumberCard('red', 1)]);
    tm.startTurn(state);
    expect(state.phase).toBe('finished');
    expect(state.winner).toBe('black');
  });
});

describe('Reyes juntos a mitad de turno', () => {
  it('un rey no puede capturar al otro rey', () => {
    // Tras Rxd2 (defendido por el rey negro), los reyes quedan juntos: el blanco
    // tiene que apartarse, no puede comerse al rey negro.
    const { state, tm } = emptyGame([
      ['king', 'white', 'd1'], ['knight', 'black', 'd2'], ['king', 'black', 'd3'],
    ]);
    state.currentPlayer = 'white';
    state.movesRemaining = 2;
    expect(tm.makeMove(state, sq('d1'), sq('d2')).success).toBe(true);
    expect(tm.makeMove(state, sq('d2'), sq('d3')).success).toBe(false);
    expect(tm.getValidMoves(state, sq('d2')).map((p) => `${p.file}${p.rank}`).sort()).toEqual(['c1', 'd1', 'e1']);
  });
});

describe('Nunca hay posiciones sin jugadas sin final', () => {
  it('jaque sin jugadas al empezar el turno es jaque mate', () => {
    const { state, tm } = emptyGame([
      ['king', 'white', 'h1'], ['pawn', 'white', 'g2'], ['pawn', 'white', 'h2'],
      ['rook', 'black', 'a1'], ['king', 'black', 'h8'],
    ]);
    state.currentPlayer = 'white';
    state.deck.setCards([GameCardFactory.createNumberCard('red', 3)]);
    tm.startTurn(state);
    expect(state.phase).toBe('finished');
    expect(state.winner).toBe('black');
  });

  it('sin jugadas a mitad de turno, el turno pasa al rival', () => {
    // El peón blanco avanza y queda bloqueado; el rey está encerrado sin jaque.
    const { state, tm } = emptyGame([
      ['king', 'white', 'a1'], ['pawn', 'white', 'h3'], ['pawn', 'black', 'h5'],
      ['queen', 'black', 'c2'], ['king', 'black', 'e8'],
    ]);
    state.currentPlayer = 'white';
    state.movesRemaining = 3;
    expect(tm.makeMove(state, sq('h3'), sq('h4')).success).toBe(true);
    expect(state.currentPlayer).toBe('black');
    expect(state.movesRemaining).toBe(0);
    expect(state.phase).toBe('playing');
  });

  it('pasar el turno a un rival en jaque y sin jugadas es jaque mate', () => {
    // Una torre devuelta por +2 puede dar jaque sin que nadie lo detecte:
    // el rival recibía el turno en jaque mate y la partida se quedaba quieta.
    const { state, tm } = emptyGame([
      ['king', 'black', 'h8'], ['pawn', 'black', 'g7'], ['pawn', 'black', 'h7'],
      ['rook', 'white', 'a8'], ['king', 'white', 'e3'],
    ]);
    state.currentPlayer = 'white';
    tm.endTurn(state);
    expect(state.phase).toBe('finished');
    expect(state.winner).toBe('white');
    expect(state.currentPlayer).toBe('black');
  });
});
