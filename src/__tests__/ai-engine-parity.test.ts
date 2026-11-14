/**
 * El motor compacto de la IA debe reproducir exactamente las reglas del juego:
 * mismas jugadas legales que MoveValidator y mismo resultado que TurnManager.
 */

import { describe, it, expect } from 'vitest';
import { GameManager, GameState } from '../core/game-state';
import { TurnManager } from '../game/turn-manager';
import { MoveValidator } from '../chess/move-validator';
import {
  EngineState, fromGameState, genLegal, makeMove, encodeMove, posToSq, sqToPos, sqName,
} from '../ai/engine/board';

function realLegal(gs: GameState): string[] {
  const validator = new MoveValidator();
  const out: string[] = [];
  for (const [, piece] of gs.board.pieces) {
    if (piece.color !== gs.currentPlayer || !piece.position) continue;
    for (const to of validator.getValidMoves(gs.board, piece, piece.position, gs.enPassant, gs.movesRemaining)) {
      out.push(sqName(posToSq(piece.position)) + sqName(posToSq(to)));
    }
  }
  return out.sort();
}

function engineLegal(s: EngineState, movesLeft: number): string[] {
  return genLegal(s, s.stm, false, movesLeft).map(m => sqName(m & 63) + sqName(m >> 6)).sort();
}

function sameState(a: EngineState, b: EngineState): void {
  expect(Array.from(a.b)).toEqual(Array.from(b.b));
  expect(Array.from(a.moved)).toEqual(Array.from(b.moved));
  expect(Array.from(a.promo)).toEqual(Array.from(b.promo));
  expect([a.epTarget, a.epVictim, a.epBy]).toEqual([b.epTarget, b.epVictim, b.epBy]);
  expect([a.wildW, a.wildB]).toEqual([b.wildW, b.wildB]);
  expect(a.capW).toEqual(b.capW);
  expect(a.capB).toEqual(b.capB);
  expect([a.kW, a.kB]).toEqual([b.kW, b.kB]);
}

describe('Motor de la IA: paridad con las reglas', () => {
  it('genera las mismas jugadas y aplica los mismos efectos que TurnManager', () => {
    let checkedPositions = 0;
    let kingCaptures = 0;
    let mates = 0;

    for (let game = 0; game < 40; game++) {
      const gm = new GameManager();
      const gs = gm.getState();
      const tm = new TurnManager();

      for (let turn = 0; turn < 120 && gs.phase === 'playing'; turn++) {
        const start = tm.startTurn(gs);
        if (start.skipped || gs.movesRemaining === 0) continue;

        while (gs.movesRemaining > 0 && gs.phase === 'playing') {
          const s = fromGameState(gs);
          const real = realLegal(gs);
          expect(engineLegal(s, gs.movesRemaining)).toEqual(real);
          checkedPositions++;
          if (real.length === 0) {
            tm.endTurn(gs);
            break;
          }

          // Preferir capturas a veces para provocar reyes comidos y mates.
          const captures = real.filter(mv => gs.board.getPieceAt(sqToPos(posToSq({ file: mv[2], rank: +mv[3] }))));
          const pool = captures.length > 0 && Math.random() < 0.5 ? captures : real;
          const mv = pool[Math.floor(Math.random() * pool.length)];
          const from = sqToPos(posToSq({ file: mv[0], rank: +mv[1] }));
          const to = sqToPos(posToSq({ file: mv[2], rank: +mv[3] }));

          const predicted = makeMove(s, encodeMove(posToSq(from), posToSq(to)));
          const res = tm.makeMove(gs, from, to, 'queen');
          expect(res.success).toBe(true);

          if ((gs.phase as string) === 'king-captured') {
            kingCaptures++;
            const rescue = tm.attemptKingRescue(gs);
            expect(rescue.success).toBe(true);
            expect(predicted.rescueBy).not.toBe(0);
            sameState(predicted, fromGameState(gs));
            break;
          }

          if ((gs.phase as string) === 'finished') {
            if (res.checkmate) mates++;
            expect(predicted.result).toBe(gs.winner === 'white' ? 1 : -1);
            break;
          }

          expect(predicted.result).toBe(0);
          sameState(predicted, fromGameState(gs));
        }
      }
    }

    expect(checkedPositions).toBeGreaterThan(1000);
    // Informativo: que el test realmente recorra los casos especiales.
    console.log(`[paridad] posiciones=${checkedPositions} reyesComidos=${kingCaptures} mates=${mates}`);
  }, 120000);
});
