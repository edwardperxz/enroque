/**
 * El motor compacto de la IA debe reproducir exactamente las reglas del juego:
 * mismas jugadas legales que TurnManager y mismo resultado que TurnManager.
 * En jaque se contrasta además con una búsqueda de referencia hecha con las
 * clases del juego (MoveValidator + ChessBoard), independiente del motor.
 */

import { describe, it, expect } from 'vitest';
import { GameManager, GameState, PlayerColor } from '../core/game-state';
import { ChessBoard } from '../core/board';
import { Position } from '../core/position';
import { TurnManager } from '../game/turn-manager';
import { MoveValidator, EnPassantState } from '../chess/move-validator';
import {
  EngineState, fromGameState, genLegal, makeMove, encodeMove, posToSq, sqToPos, sqName,
  CHECK_ESCAPE_HORIZON,
} from '../ai/engine/board';

function realLegal(gs: GameState): string[] {
  const tm = new TurnManager();
  const out: string[] = [];
  for (const [, piece] of gs.board.pieces) {
    if (piece.color !== gs.currentPlayer || !piece.position) continue;
    for (const to of tm.getValidMoves(gs, piece.position)) {
      out.push(sqName(posToSq(piece.position)) + sqName(posToSq(to)));
    }
  }
  return out.sort();
}

// ─── Referencia en jaque (lenta, solo para el test) ──────────────────────────

const validator = new MoveValidator();
const enemyOf = (c: PlayerColor): PlayerColor => (c === 'white' ? 'black' : 'white');

/** Todas las jugadas del bando sin exigir que su rey quede a salvo. */
function looseMoves(board: ChessBoard, color: PlayerColor, ep: EnPassantState | null): [Position, Position][] {
  const out: [Position, Position][] = [];
  for (const [, piece] of board.pieces) {
    if (piece.color !== color || !piece.position) continue;
    for (const to of validator.getValidMoves(board, piece, piece.position, ep, true)) out.push([piece.position, to]);
  }
  return out;
}

/** Aplica la jugada en una copia (corona a dama; en jaque no hay enroque). */
function applyCopy(board: ChessBoard, from: Position, to: Position, ep: EnPassantState | null): ChessBoard {
  const nb = new ChessBoard();
  for (const [, p] of board.pieces) nb.setPiece({ ...p, position: null }, { ...p.position! });
  const piece = nb.getPieceAt(from)!;
  const v = validator.validate({ board: nb, piece, from, to, isCapture: !!nb.getPieceAt(to), enPassant: ep, relaxKingSafety: true });
  if (v.enPassantVictim) nb.removePiece(v.enPassantVictim);
  nb.movePiece(from, to);
  if (v.promotion) piece.type = 'queen';
  return nb;
}

/** Sale del jaque: el rey queda a salvo o se ha comido al rey rival. */
function resolved(board: ChessBoard, color: PlayerColor): boolean {
  return !MoveValidator.findKing(board, enemyOf(color)) || !MoveValidator.isKingInCheck(board, color);
}

function canEscapeRef(board: ChessBoard, color: PlayerColor, d: number): boolean {
  const moves = looseMoves(board, color, null);
  const next = moves.map(([f, t]) => applyCopy(board, f, t, null));
  if (next.some(nb => resolved(nb, color))) return true;
  return d > 1 && next.some(nb => canEscapeRef(nb, color, d - 1));
}

function referenceInCheck(gs: GameState): string[] {
  const color = gs.currentPlayer;
  const depth = Math.min(Math.max(1, gs.movesRemaining), CHECK_ESCAPE_HORIZON);
  const all = looseMoves(gs.board, color, gs.enPassant ?? null);
  const name = ([f, t]: [Position, Position]) => sqName(posToSq(f)) + sqName(posToSq(t));
  const ok = all.filter(([f, t]) => {
    const nb = applyCopy(gs.board, f, t, gs.enPassant ?? null);
    return resolved(nb, color) || (depth > 1 && canEscapeRef(nb, color, depth - 1));
  });
  return (ok.length > 0 ? ok : all).map(name).sort();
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
    let inCheckChecked = 0;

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
          if (MoveValidator.isKingInCheck(gs.board, gs.currentPlayer) && inCheckChecked < 500) {
            expect(real).toEqual(referenceInCheck(gs));
            inCheckChecked++;
          }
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
    console.log(`[paridad] posiciones=${checkedPositions} enJaque=${inCheckChecked} reyesComidos=${kingCaptures} mates=${mates}`);
    expect(inCheckChecked).toBeGreaterThan(10);
  }, 120000);
});
