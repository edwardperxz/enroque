import { describe, it, expect } from 'vitest';
import { GameManager } from '../core/game-state';
import { serializeGameState } from '../ui/pages/game-utils';

/**
 * Regresión: serializeGameState recorría un inexistente `board.layers`, lanzaba y ninguna
 * jugada online (movimiento o carta) llegaba al servidor.
 */
describe('serializeGameState', () => {
  it('serializa las 32 piezas iniciales con su casilla', () => {
    const state = new GameManager().getState();
    const parsed = JSON.parse(serializeGameState(state));
    const pieces = parsed.board.pieces;

    expect(Object.keys(pieces)).toHaveLength(32);
    expect(pieces['e-1']).toMatchObject({ type: 'king', color: 'white', position: { file: 'e', rank: 1 } });
    expect(pieces['d-8']).toMatchObject({ type: 'queen', color: 'black' });
  });

  it('refleja un movimiento hecho en el tablero', () => {
    const state = new GameManager().getState();
    const knight = state.board.removePiece({ file: 'g', rank: 1 })!;
    state.board.setPiece(knight, { file: 'f', rank: 3 });

    const pieces = JSON.parse(serializeGameState(state)).board.pieces;
    expect(pieces['g-1']).toBeUndefined();
    expect(pieces['f-3']).toMatchObject({ type: 'knight', color: 'white' });
  });

  it('incluye turno, jugadores y piezas capturadas', () => {
    const parsed = JSON.parse(serializeGameState(new GameManager().getState()));
    expect(parsed.players.white.color).toBe('white');
    expect(parsed.capturedPieces).toEqual({ white: [], black: [] });
    expect(parsed.colorSwapped).toBe(false);
  });
});
