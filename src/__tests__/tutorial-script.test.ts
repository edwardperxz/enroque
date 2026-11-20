import { describe, it, expect } from 'vitest';
import { GameManager, oppositeColor } from '../core/game-state';
import { TurnManager } from '../game/turn-manager';
import { parseSquare } from '../ui/pages/game-utils';
import {
  rigTutorialDeck,
  getTutorialStep,
  TUTORIAL_MOVES,
  TUTORIAL_AI_ATTACK,
} from '../ui/pages/game/tutorial';

describe('Tutorial de la primera partida', () => {
  it('el guion se cumple de principio a fin con el motor real', () => {
    const gm = new GameManager();
    const gs = gm.getState();
    const tm = new TurnManager();
    rigTutorialDeck(gs.deck);
    const seat = 'white' as const;
    const human = () => (gs.colorSwapped ? oppositeColor(seat) : seat);
    const move = (from: string, to: string) => {
      const r = tm.makeMove(gs, parseSquare(from)!, parseSquare(to)!);
      expect(r.success, `${from}-${to}: ${r.reason}`).toBe(true);
      return r;
    };

    expect(getTutorialStep(gs, human())).toBe('draw');
    expect(tm.startTurn(gs).card).toMatchObject({ type: 'number', value: 2 });
    expect(getTutorialStep(gs, human())).toBe('pawn');
    move(TUTORIAL_MOVES.pawn!.from, TUTORIAL_MOVES.pawn!.to);
    expect(getTutorialStep(gs, human())).toBe('knight');
    move(TUTORIAL_MOVES.knight!.from, TUTORIAL_MOVES.knight!.to);
    expect(getTutorialStep(gs, human())).toBe('aiTurn');

    expect(tm.startTurn(gs).card?.type).toBe('skip');
    expect(getTutorialStep(gs, human())).toBe('skip');

    expect(tm.startTurn(gs).card?.type).toBe('reverse');
    expect(human()).toBe('black');
    expect(getTutorialStep(gs, human())).toBe('reverse');
    move(TUTORIAL_MOVES.reverse!.from, TUTORIAL_MOVES.reverse!.to);
    expect(getTutorialStep(gs, human())).toBe('aiTurn2');

    expect(tm.startTurn(gs).card).toMatchObject({ type: 'number', value: 4 });
    expect(getTutorialStep(gs, human())).toBe('attack');
    let last;
    for (const m of TUTORIAL_AI_ATTACK) last = move(m.from, m.to);
    expect(last!.kingCaptured).toBe(true);
    expect(gs.phase).toBe('king-captured');
    expect(getTutorialStep(gs, human())).toBe('rescue');

    expect(tm.attemptKingRescue(gs).success).toBe(true);
    expect(getTutorialStep(gs, human())).toBe('free');
    expect(gs.currentPlayer).toBe('black'); // el turno sigue siendo del jugador

    // Al jugador le sale el +2 y recupera su peón.
    const plus2 = tm.startTurn(gs);
    expect(plus2.card?.type).toBe('draw-two');
    expect(plus2.effect?.restoredPieces?.map((p) => p.type)).toEqual(['pawn']);

    // La IA roba un 1: ninguna pieza blanca llega al rey de e8 en una jugada.
    expect(gs.currentPlayer).toBe('white');
    expect(tm.startTurn(gs).card).toMatchObject({ type: 'number', value: 1 });
    const king = { file: 'e', rank: 8 } as const;
    for (const [, p] of gs.board.pieces) {
      if (p.color !== 'white' || !p.position) continue;
      const hits = tm.getValidMoves(gs, p.position).some((m) => m.file === king.file && m.rank === king.rank);
      expect(hits, `${p.type} en ${p.position.file}${p.position.rank} alcanza al rey`).toBe(false);
    }
  });
});
