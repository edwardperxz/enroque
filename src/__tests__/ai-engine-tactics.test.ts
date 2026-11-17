/**
 * Tácticas propias de ENROQUE que la IA debe ver (no son de ajedrez común).
 */

import { describe, it, expect } from 'vitest';
import { GameManager, GameState, PlayerColor } from '../core/game-state';
import { PieceFactory, PieceType } from '../core/piece';
import { Position } from '../core/position';
import { GameCardFactory } from '../cards/card';
import { TurnManager } from '../game/turn-manager';
import { MoveValidator } from '../chess/move-validator';
import { computeDecision } from '../ai/ai-player';
import { fromGameState } from '../ai/engine/board';
import { findKingRaid } from '../ai/engine/raid';
import { Difficulty } from '../ai/types';

type Placement = [PieceType, PlayerColor, string];

function setup(pieces: Placement[], opts: { toMove: PlayerColor; moves: number; wildW?: boolean; wildB?: boolean }): GameState {
  const gs = new GameManager().getState();
  gs.board.pieces.clear();
  for (const [type, color, sq] of pieces) {
    const pos: Position = { file: sq[0] as Position['file'], rank: Number(sq[1]) as Position['rank'] };
    const piece = PieceFactory.create(type, color, pos);
    piece.hasMoved = true;
    gs.board.setPiece(piece, pos);
  }
  gs.currentPlayer = opts.toMove;
  gs.movesRemaining = opts.moves;
  gs.currentCard = GameCardFactory.createNumberCard('red', opts.moves);
  gs.players.get('white')!.savedWild = opts.wildW ? GameCardFactory.createWild(2) : null;
  gs.players.get('black')!.savedWild = opts.wildB ? GameCardFactory.createWild(3) : null;
  return gs;
}

/** Ejecuta la decisión con las reglas reales y devuelve el estado final. */
function play(gs: GameState, difficulty: Difficulty) {
  const decision = computeDecision(gs, difficulty, { rng: () => 0.5 });
  const tm = new TurnManager();
  const results = decision.moves.map(m =>
    tm.makeMove(gs, { file: m.from[0] as Position['file'], rank: +m.from[1] as Position['rank'] },
      { file: m.to[0] as Position['file'], rank: +m.to[1] as Position['rank'] }, 'queen')
  );
  return { decision, results };
}

const LEVELS: Difficulty[] = ['medium', 'hard', 'expert'];

describe('IA: tácticas de ENROQUE', () => {
  it.each(LEVELS)('%s: con 2 jugadas da jaque y se come al rey sin escudo', (level) => {
    // La torre da jaque en a8 y la segunda jugada se come al rey.
    const gs = setup([
      ['king', 'white', 'g1'], ['pawn', 'white', 'g2'], ['pawn', 'white', 'h2'], ['rook', 'white', 'a1'],
      ['king', 'black', 'e7'], ['pawn', 'black', 'a7'], ['pawn', 'black', 'b7'],
    ], { toMove: 'white', moves: 2 });
    play(gs, level);
    expect(gs.phase).toBe('finished');
    expect(gs.winner).toBe('white');
  });

  it.each(LEVELS)('%s: si el rival tiene escudo, no cambia la dama por el escudo', (level) => {
    // Con 2 jugadas podría dar jaque y comerse el rey, pero el escudo lo rescataría
    // y la dama desaparecería. Y el mate ya no gana (decide la carta del rival):
    // la partida sigue y la IA conserva la dama.
    const gs = setup([
      ['king', 'white', 'f6'], ['queen', 'white', 'g1'],
      ['king', 'black', 'h8'], ['pawn', 'black', 'a7'],
    ], { toMove: 'white', moves: 2, wildB: true });
    play(gs, level);
    expect(gs.phase).toBe('playing');
    const queen = [...gs.board.pieces.values()].find(p => p.type === 'queen' && p.color === 'white');
    expect(queen).toBeDefined();
  });

  it('el mate no termina la partida: el rey acorralado puede mover libremente', () => {
    // Mate del pastor: Dxf7 con el alfil de c4 detrás. En ENROQUE decide la carta.
    const gs = setup([
      ['king', 'white', 'e1'], ['queen', 'white', 'h5'], ['bishop', 'white', 'c4'],
      ['king', 'black', 'e8'], ['queen', 'black', 'd8'], ['bishop', 'black', 'f8'], ['knight', 'black', 'g8'],
      ['bishop', 'black', 'c8'], ['knight', 'black', 'b8'], ['rook', 'black', 'a8'], ['rook', 'black', 'h8'],
      ['pawn', 'black', 'f7'], ['pawn', 'black', 'e7'], ['pawn', 'black', 'd7'], ['pawn', 'black', 'g7'],
    ], { toMove: 'white', moves: 1 });
    const tm = new TurnManager();
    const res = tm.makeMove(gs, { file: 'h', rank: 5 }, { file: 'f', rank: 7 });
    expect(res.success).toBe(true);
    expect(res.checkmate).toBe(true);
    expect(gs.phase).toBe('playing');
    expect(gs.currentPlayer).toBe('black');
    expect(MoveValidator.isKingTrapped(gs.board, 'black', gs.enPassant)).toBe(true);

    // Con 2 jugadas: Rxf7 (sigue en jaque por el alfil) y después el rey se pone a salvo.
    gs.movesRemaining = 2;
    gs.currentCard = GameCardFactory.createNumberCard('red', 2);
    expect(tm.makeMove(gs, { file: 'e', rank: 8 }, { file: 'f', rank: 7 }).success).toBe(true);
    const safe = tm.getValidMoves(gs, { file: 'f', rank: 7 });
    expect(safe.length).toBeGreaterThan(0);
    expect(tm.makeMove(gs, { file: 'f', rank: 7 }, safe[0]).success).toBe(true);
    expect(MoveValidator.isKingInCheck(gs.board, 'black')).toBe(false);
    expect(gs.phase).toBe('playing');
  });

  describe('en jaque, lo que cuenta es poder salir con las jugadas del turno', () => {
    // Mate del pasillo a medias: la torre de a1 da jaque al rey de h1, encerrado
    // por sus peones. Salidas: tapar con Td1 (1 jugada), g3 + Rg2 (2 jugadas),
    // o acercar la torre (Ta3) y comerse a la atacante (2 jugadas).
    const corridor = (moves: number) => setup([
      ['king', 'white', 'h1'], ['pawn', 'white', 'g2'], ['pawn', 'white', 'h2'], ['rook', 'white', 'd3'], ['pawn', 'white', 'b4'],
      ['king', 'black', 'a8'], ['rook', 'black', 'a1'],
    ], { toMove: 'white', moves });
    const sq = (s: string): Position => ({ file: s[0] as Position['file'], rank: Number(s[1]) as Position['rank'] });
    const dests = (gs: GameState, from: string) => new TurnManager().getValidMoves(gs, sq(from)).map(p => p.file + p.rank).sort();

    it('con 1 jugada hay que salir ya: solo vale tapar', () => {
      const gs = corridor(1);
      expect(dests(gs, 'd3')).toEqual(['d1']);
      expect(dests(gs, 'g2')).toEqual([]);
      expect(dests(gs, 'b4')).toEqual([]);
    });

    it('con 2 jugadas puede acercar una pieza y comerse al atacante', () => {
      const gs = corridor(2);
      const tm = new TurnManager();
      expect(dests(gs, 'd3')).toContain('a3');
      expect(tm.makeMove(gs, sq('d3'), sq('a3')).success).toBe(true);
      expect(MoveValidator.isKingInCheck(gs.board, 'white')).toBe(true);
      // Última jugada: ahora sí tiene que salir del jaque (o comerse al rey rival).
      expect(dests(gs, 'a3')).toEqual(['a1', 'a8']);
      expect(tm.makeMove(gs, sq('a3'), sq('a1')).success).toBe(true);
      expect(MoveValidator.isKingInCheck(gs.board, 'white')).toBe(false);
      expect(gs.currentPlayer).toBe('black');
    });

    it('con 2 jugadas puede abrir hueco al rey (g3 y Rg2) o mover otra pieza si la salida sigue a mano', () => {
      const gs = corridor(2);
      expect(dests(gs, 'g2')).toEqual(['g3']);
      // b5 no salva, pero después aún se puede tapar con Td1.
      expect(dests(gs, 'b4')).toEqual(['b5']);
      const tm = new TurnManager();
      expect(tm.makeMove(gs, sq('g2'), sq('g3')).success).toBe(true);
      expect(dests(gs, 'h1')).toEqual(['g2']);
      expect(tm.makeMove(gs, sq('h1'), sq('g2')).success).toBe(true);
      expect(MoveValidator.isKingInCheck(gs.board, 'white')).toBe(false);
    });

    it('no deja una jugada que gasta la salida: Th3 necesita 3 jugadas para salvarse', () => {
      const tm = new TurnManager();
      const two = corridor(2);
      expect(dests(two, 'd3')).not.toContain('h3');
      const res = tm.makeMove(two, sq('d3'), sq('h3'));
      expect(res.success).toBe(false);
      expect(res.reason).toBe('Con esa jugada ya no podrías salir del jaque este turno');

      const three = corridor(3);
      expect(dests(three, 'd3')).toContain('h3');
    });

    it('el rey no se esconde en la línea de la torre que le da jaque', () => {
      const gs = setup([
        ['king', 'white', 'e2'], ['pawn', 'white', 'a2'],
        ['king', 'black', 'a8'], ['rook', 'black', 'e8'],
      ], { toMove: 'white', moves: 1 });
      const d = dests(gs, 'e2');
      expect(d).not.toContain('e1');
      expect(d).not.toContain('e3');
      expect(d).toContain('d1');
    });

    it.each(LEVELS)('%s: en jaque con 2 jugadas, prepara el caballo y se come la dama atacante', (level) => {
      // Dama negra en e5 da jaque. Antes había que huir; ahora Cg4 y Cxe5.
      const gs = setup([
        ['king', 'white', 'e1'], ['knight', 'white', 'h2'], ['pawn', 'white', 'a2'], ['pawn', 'white', 'b2'],
        ['king', 'black', 'h8'], ['queen', 'black', 'e5'], ['pawn', 'black', 'g7'], ['pawn', 'black', 'h7'],
      ], { toMove: 'white', moves: 2, wildW: true, wildB: true });
      const { results } = play(gs, level);
      expect(results.every(r => r.success)).toBe(true);
      const blackQueen = [...gs.board.pieces.values()].find(p => p.type === 'queen' && p.color === 'black');
      expect(blackQueen).toBeUndefined();
      expect(MoveValidator.isKingInCheck(gs.board, 'white')).toBe(false);
    });
  });

  it.each(LEVELS)('%s: usa todas las jugadas de la carta (5)', (level) => {
    const gs = new GameManager().getState();
    gs.movesRemaining = 5;
    gs.currentCard = GameCardFactory.createNumberCard('red', 5);
    const { decision, results } = play(gs, level);
    expect(results.every(r => r.success)).toBe(true);
    // O gana antes, o juega las 5.
    if (gs.phase === 'playing') expect(decision.moves.length).toBe(5);
  });

  it.each(['hard', 'expert'] as Difficulty[])('%s: con varias jugadas se come una pieza defendida y se retira', (level) => {
    // La dama blanca come el caballo defendido de d5 y, con la segunda jugada, se pone a salvo.
    const gs = setup([
      ['king', 'white', 'g1'], ['pawn', 'white', 'f2'], ['pawn', 'white', 'g2'], ['pawn', 'white', 'h2'], ['queen', 'white', 'd1'],
      ['king', 'black', 'g8'], ['pawn', 'black', 'f7'], ['pawn', 'black', 'g7'], ['pawn', 'black', 'h7'],
      ['knight', 'black', 'd5'], ['pawn', 'black', 'e6'],
    ], { toMove: 'white', moves: 2, wildW: true, wildB: true });
    play(gs, level);
    const knight = [...gs.board.pieces.values()].find(p => p.type === 'knight' && p.color === 'black');
    const queen = [...gs.board.pieces.values()].find(p => p.type === 'queen' && p.color === 'white');
    expect(knight).toBeUndefined();
    expect(queen).toBeDefined();
  });

  it.each(['hard', 'expert'] as Difficulty[])('%s: pone a salvo la dama atacada aunque no esté en jaque', (level) => {
    // El peón negro de e5 ataca la dama de d4 (y el caballo de c6 cubre su retaguardia).
    const gs = setup([
      ['king', 'white', 'g1'], ['pawn', 'white', 'f2'], ['pawn', 'white', 'g2'], ['pawn', 'white', 'h2'], ['queen', 'white', 'd4'],
      ['king', 'black', 'g8'], ['pawn', 'black', 'f7'], ['pawn', 'black', 'g7'], ['pawn', 'black', 'h7'], ['pawn', 'black', 'e5'],
      ['knight', 'black', 'c6'], ['rook', 'black', 'a8'],
    ], { toMove: 'white', moves: 1, wildW: true, wildB: true });
    play(gs, level);
    const queen = [...gs.board.pieces.values()].find(p => p.type === 'queen' && p.color === 'white')!;
    expect(queen).toBeDefined();
    // La dama no debe quedar en una casilla que ataquen las negras.
    expect(MoveValidator.isSquareAttackedBy(gs.board, queen.position!, 'black')).toBe(false);
  });

  it.each(LEVELS)('%s: con 4 jugadas camina con la torre hasta el rey sin escudo', (level) => {
    // Td8, Txd2, Txe2+, Txe1: ninguna jugada intermedia "parece" buena por sí sola.
    const gs = setup([
      ['king', 'white', 'e1'], ['bishop', 'white', 'd2'], ['pawn', 'white', 'e2'], ['pawn', 'white', 'f2'],
      ['pawn', 'white', 'g2'], ['queen', 'white', 'e6'], ['rook', 'white', 'h1'],
      ['king', 'black', 'g8'], ['rook', 'black', 'a8'], ['pawn', 'black', 'g7'], ['pawn', 'black', 'h7'], ['pawn', 'black', 'f7'],
    ], { toMove: 'black', moves: 4, wildB: true });
    play(gs, level);
    expect(gs.phase).toBe('finished');
    expect(gs.winner).toBe('black');
  });

  it.each(['hard', 'expert'] as Difficulty[])('%s: no deja el rey sin escudo al alcance de una incursión', (level) => {
    // Blancas sin escudo: la torre negra de a8 llega al rey en pocas jugadas
    // si la torre blanca no cubre la primera fila. La IA debe cerrar la ruta.
    const gs = setup([
      ['king', 'white', 'e1'], ['pawn', 'white', 'd2'], ['pawn', 'white', 'e2'], ['pawn', 'white', 'f2'],
      ['rook', 'white', 'h1'], ['knight', 'white', 'c3'], ['pawn', 'white', 'b6'],
      ['king', 'black', 'g8'], ['rook', 'black', 'a8'], ['pawn', 'black', 'g7'], ['pawn', 'black', 'h7'], ['pawn', 'black', 'f7'],
    ], { toMove: 'white', moves: 1, wildB: true });
    play(gs, level);
    // Tras su jugada, ninguna pieza negra debe poder comerse al rey blanco en ≤ 2 jugadas.
    const s = fromGameState(gs);
    const raid = findKingRaid(s, -1, 2);
    expect(raid).toBeNull();
  });

  it('rescata siempre al rey si tiene escudo', () => {
    const gs = new GameManager().getState();
    gs.phase = 'king-captured';
    gs.kingCaptureState = {
      capturedKing: { color: 'black', position: { file: 'e', rank: 8 }, capturedBy: { file: 'e', rank: 8 }, capturedByPiece: 'queen' },
      awaitingRescue: true,
    };
    for (const level of ['easy', 'medium', 'hard', 'expert'] as Difficulty[]) {
      expect(computeDecision(gs, level).shouldRescueKing).toBe(true);
    }
  });
});
