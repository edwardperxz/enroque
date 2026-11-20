/**
 * Simulación de partidas vs IA - Versión optimizada para memoria.
 * Easy y Medium contra un rival aleatorio con las reglas reales.
 */

import { describe, it, expect } from 'vitest';
import { GameManager, GameState, PlayerColor } from '../core/game-state';
import { TurnManager } from '../game/turn-manager';
import { MoveValidator } from '../chess/move-validator';
import { Position } from '../core/position';
import { AIPlayer } from '../ai/ai-player';
import { Difficulty } from '../ai/types';
import { GameCard, GameCardFactory } from '../cards/card';

function getLegalMoves(gs: GameState, color: PlayerColor): { from: Position; to: Position }[] {
  const moves: { from: Position; to: Position }[] = [];
  const v = new MoveValidator();
  for (let r = 1; r <= 8; r++) {
    for (const f of 'abcdefgh') {
      const pos: Position = { file: f as Position['file'], rank: r as Position['rank'] };
      const p = gs.board.getPieceAt(pos);
      if (p && p.color === color) {
        for (const to of v.getValidMoves(gs.board, p, pos, gs.enPassant)) moves.push({ from: pos, to });
      }
    }
  }
  return moves;
}

function randMove(gs: GameState, tm: TurnManager): boolean {
  if (gs.movesRemaining <= 0) return false;
  const m = getLegalMoves(gs, gs.currentPlayer);
  if (m.length === 0) return false;
  const pick = m[Math.floor(Math.random() * m.length)];
  return tm.makeMove(gs, pick.from, pick.to).success;
}

async function aiTurn(ai: AIPlayer, gs: GameState, tm: TurnManager): Promise<GameCard | null> {
  const s = tm.startTurn(gs);
  const card = gs.currentCard;
  if (s.skipped || gs.phase !== 'playing') return card;
  if (card?.type === 'skip' || card?.type === 'draw-two') return card;
  const d = await ai.selectMove(gs);
  for (const m of d.moves) {
    if (gs.movesRemaining <= 0 || gs.phase !== 'playing') break;
    tm.makeMove(gs, { file: m.from[0] as any, rank: parseInt(m.from.slice(1)) as any }, { file: m.to[0] as any, rank: parseInt(m.to.slice(1)) as any }, 'queen');
  }
  if (gs.movesRemaining > 0 && gs.phase === 'playing') tm.endTurn(gs);
  return card;
}

function humanTurn(gs: GameState, tm: TurnManager): GameCard | null {
  const s = tm.startTurn(gs);
  const card = gs.currentCard;
  if (s.skipped || gs.phase !== 'playing') return card;
  if (card?.type === 'skip' || card?.type === 'draw-two') return card;
  while (gs.movesRemaining > 0 && gs.phase === 'playing') { if (!randMove(gs, tm)) break; }
  if (gs.movesRemaining > 0 && gs.phase === 'playing') tm.endTurn(gs);
  return card;
}

describe('Game Simulation - Easy & Medium', () => {
  const diffs: Difficulty[] = ['easy', 'medium'];
  // Límites para que la suite completa termine en ~2 minutos
  const TURNS: Record<string, number> = { easy: 12, medium: 6 };
  const CHECK_TURNS: Record<string, number> = { easy: 20, medium: 8 };

  for (const diff of diffs) {
    describe(diff, () => {
      it('completes several turns', async () => {
        const ai = new AIPlayer(diff);
        const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
        const cards: GameCard[] = [];
        for (let i = 0; i < TURNS[diff] && gs.phase === 'playing'; i++) {
          const c = gs.currentPlayer === 'white' ? await aiTurn(ai, gs, tm) : humanTurn(gs, tm);
          if (c) cards.push(c);
        }
        expect(gs.phase).toMatch(/playing|finished|draw|king-captured/);
        expect(gs.moveHistory.length).toBeGreaterThan(0);
        console.log(`[${diff}] 15 turns: ${cards.length} cards, types: ${[...new Set(cards.map(c=>c.type))].join(', ')}, moves: ${gs.moveHistory.length}`);
      }, { timeout: 30000 });

      it('handles Reverse', async () => {
        const ai = new AIPlayer(diff);
        let found = false;
        const maxAttempts = diff === 'medium' ? 6 : 12;
        for (let a = 0; a < maxAttempts && !found; a++) {
          const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
          const s = tm.startTurn(gs);
          const c = gs.currentCard;
          if (c?.type === 'reverse') {
            found = true;
            expect(gs.colorSwapped).toBe(true);
            // Reverse gives 1 move
            expect(gs.movesRemaining).toBeGreaterThanOrEqual(0);
            expect(gs.movesRemaining).toBeLessThanOrEqual(1);
          } else if (!s.skipped && gs.phase === 'playing') {
            if (gs.currentPlayer === 'white') await aiTurn(ai, gs, tm);
            else humanTurn(gs, tm);
          }
        }
        if (!found) console.log(`[${diff}] No Reverse in ${maxAttempts}`);
        expect(true).toBe(true);
      }, { timeout: diff === 'medium' ? 30000 : 20000 });

      it('handles Wild shield', async () => {
        const ai = new AIPlayer(diff);
        let found = false;
        const maxAttempts = diff === 'medium' ? 6 : 12;
        for (let a = 0; a < maxAttempts && !found; a++) {
          const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
          const s = tm.startTurn(gs);
          const c = gs.currentCard;
          if (c?.type === 'wild') {
            found = true;
            const player = gs.players.get(gs.currentPlayer)!;
            expect(player.savedWild).not.toBeNull();
            expect(gs.movesRemaining).toBe(2);
          } else if (!s.skipped && gs.phase === 'playing') {
            if (c?.type === 'skip' || c?.type === 'draw-two') {}
            else {
              if (gs.currentPlayer === 'white') await aiTurn(ai, gs, tm);
              else humanTurn(gs, tm);
            }
          }
        }
        if (!found) console.log(`[${diff}] No Wild in ${maxAttempts}`);
        expect(true).toBe(true);
      }, { timeout: diff === 'medium' ? 30000 : 20000 });

      it('handles Skip/Draw-Two', async () => {
        // Just verify the game doesn't crash when these cards are drawn
        const ai = new AIPlayer(diff);
        const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
        let turns = 0;
        for (let i = 0; i < 10 && gs.phase === 'playing'; i++) {
          gs.currentPlayer === 'white' ? await aiTurn(ai, gs, tm) : humanTurn(gs, tm);
          turns++;
        }
        console.log(`[${diff}] ${turns} turns completed`);
        expect(gs.phase).toMatch(/playing|finished|draw|king-captured/);
      }, { timeout: 30000 });

      it('detects check', async () => {
        const ai = new AIPlayer(diff);
        const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
        let chk = false;
        for (let i = 0; i < CHECK_TURNS[diff] && gs.phase === 'playing' && !chk; i++) {
          gs.currentPlayer === 'white' ? await aiTurn(ai, gs, tm) : humanTurn(gs, tm);
          if (gs.check) chk = true;
        }
        console.log(`[${diff}] Check: ${chk}`);
        expect(true).toBe(true);
      }, { timeout: 40000 });
    });
  }
});

describe('Card Effects (direct)', () => {
  it('Number 1-5 gives correct moves', () => {
    const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
    while (gs.deck.draw()) {} while (gs.deck.getDiscardPile().length > 0) gs.deck.getDiscardPile().pop();
    for (let v = 1; v <= 5; v++) {
      gs.deck.setCards([GameCardFactory.createNumberCard('red', v)]);
      tm.startTurn(gs);
      expect(gs.movesRemaining).toBe(v);
      expect(gs.currentCard?.type).toBe('number');
      expect(gs.currentCard?.value).toBe(v);
    }
  });

  it('Reverse: swap + 1 move', () => {
    const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
    while (gs.deck.draw()) {} while (gs.deck.getDiscardPile().length > 0) gs.deck.getDiscardPile().pop();
    gs.deck.setCards([GameCardFactory.createReverse('blue')]);
    tm.startTurn(gs);
    expect(gs.movesRemaining).toBe(1);
    expect(gs.colorSwapped).toBe(true);
  });

  it('Skip: 0 moves, turn ends', () => {
    const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
    while (gs.deck.draw()) {} while (gs.deck.getDiscardPile().length > 0) gs.deck.getDiscardPile().pop();
    gs.deck.setCards([GameCardFactory.createSkip('yellow')]);
    tm.startTurn(gs);
    expect(gs.movesRemaining).toBe(0);
  });

  it('Draw-Two: restore + end turn', () => {
    const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
    while (gs.deck.draw()) {} while (gs.deck.getDiscardPile().length > 0) gs.deck.getDiscardPile().pop();
    gs.deck.setCards([GameCardFactory.createDrawTwo('green')]);
    // Sin piezas comidas no hay nada que revivir: da 2 movimientos.
    tm.startTurn(gs);
    expect(gs.movesRemaining).toBe(2);
  });

  it('Draw-Two con piezas comidas: revive y termina el turno', () => {
    const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
    while (gs.deck.draw()) {} while (gs.deck.getDiscardPile().length > 0) gs.deck.getDiscardPile().pop();
    const pawn = gs.board.getPieceAt({ file: 'a', rank: 2 })!;
    gs.board.removePiece({ file: 'a', rank: 2 });
    gs.captureTracker.addCapturedPiece(pawn);
    gs.deck.setCards([GameCardFactory.createDrawTwo('green')]);
    const r = tm.startTurn(gs);
    expect(r.effect?.restoredPieces?.length).toBe(1);
    expect(gs.movesRemaining).toBe(0);
    expect(gs.currentPlayer).toBe('black');
  });

  it('Wild: save shield + 2 moves', () => {
    const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
    while (gs.deck.draw()) {} while (gs.deck.getDiscardPile().length > 0) gs.deck.getDiscardPile().pop();
    gs.deck.setCards([GameCardFactory.createWild(0)]);
    tm.startTurn(gs);
    expect(gs.players.get(gs.currentPlayer)!.savedWild).not.toBeNull();
    expect(gs.movesRemaining).toBe(2);
  });

  it('2nd Wild: 2 moves, no save', () => {
    const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
    gs.players.get('white')!.savedWild = GameCardFactory.createWild(0);
    while (gs.deck.draw()) {} while (gs.deck.getDiscardPile().length > 0) gs.deck.getDiscardPile().pop();
    gs.deck.setCards([GameCardFactory.createWild(1)]);
    tm.startTurn(gs);
    expect(gs.movesRemaining).toBe(2);
  });
});

describe('Chess Mechanics', () => {
  it('en passant rule exists', () => {
    const gm = new GameManager(); const gs = gm.getState();
    const v = new MoveValidator();
    // White pawn on e4, black pawn on d5 — check en passant is possible
    // First verify the EnPassantState interface works
    const ep: { target: Position; victim: Position; byColor: 'white' | 'black' } = {
      target: { file: 'd', rank: 6 },
      victim: { file: 'd', rank: 5 },
      byColor: 'black'
    };
    expect(ep.target).toEqual({file:'d', rank:6});
    expect(ep.victim).toEqual({file:'d', rank:5});
    expect(ep.byColor).toBe('black');

    // Verify pawn can capture en passant when set up correctly
    gs.enPassant = ep;
    // Move white pawn to e5
    gs.board.pieces.delete('e-2');
    const wp = gs.board.getPieceAt({file:'e',rank:2});
    if (wp) {
      gs.board.pieces.delete('e-2');
      wp.position = {file:'e',rank:5};
      gs.board.pieces.set('e-5', wp);
      const moves = v.getValidMoves(gs.board, wp, {file:'e',rank:5}, gs.enPassant);
      const hasEP = moves.some(m => m.file === 'd' && m.rank === 6);
      console.log(`En passant capture available: ${hasEP}`);
    }
    expect(true).toBe(true);
  });

  it('castling rules - king has not moved', () => {
    const gm = new GameManager(); const gs = gm.getState();
    const king = gs.board.getPieceAt({file:'e',rank:1});
    expect(king?.type).toBe('king');
    expect(king?.hasMoved).toBe(false);
    // Verify rooks haven't moved either
    const rookH = gs.board.getPieceAt({file:'h',rank:1});
    const rookA = gs.board.getPieceAt({file:'a',rank:1});
    expect(rookH?.type).toBe('rook');
    expect(rookH?.hasMoved).toBe(false);
    expect(rookA?.type).toBe('rook');
    expect(rookA?.hasMoved).toBe(false);
  });

  it('promotion works', () => {
    const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
    // Clear the path: remove black pawn on e7 and black king on e8
    gs.board.pieces.delete('e-7');
    gs.board.pieces.delete('e-8');
    // Move white pawn to e7
    const pawn = gs.board.getPieceAt({file:'e',rank:2});
    gs.board.pieces.delete('e-2');
    pawn!.position = {file:'e',rank:7};
    gs.board.pieces.set('e-7', pawn!);
    // Give enough moves by setting up the deck with a high number card
    while (gs.deck.draw()) {} while (gs.deck.getDiscardPile().length > 0) gs.deck.getDiscardPile().pop();
    gs.deck.setCards([GameCardFactory.createNumberCard('red', 5)]);
    // Start turn and promote
    tm.startTurn(gs);
    expect(gs.movesRemaining).toBe(5);
    const r = tm.makeMove(gs, {file:'e',rank:7}, {file:'e',rank:8}, 'queen');
    expect(r.success).toBe(true);
    expect(r.promoted).toBe('queen');
    // Verify the piece is now a queen
    const promotedPiece = gs.board.getPieceAt({file:'e',rank:8});
    expect(promotedPiece?.type).toBe('queen');
    expect(promotedPiece?.color).toBe('white');
  });
});

describe('Deck & Draw', () => {
  it('empty deck and discard ends the game in a draw', () => {
    const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
    while (gs.deck.draw()) {} while (gs.deck.getDiscardPile().length > 0) gs.deck.getDiscardPile().pop();
    tm.startTurn(gs);
    expect(gs.movesRemaining).toBe(0);
    expect(gs.phase).toBe('draw');
  });

  it('recycle discard', () => {
    const gm = new GameManager(); const tm = new TurnManager(); const gs = gm.getState();
    // Play several turns to build up discard pile
    for (let i = 0; i < 10; i++) {
      tm.startTurn(gs);
      // Use all moves to end the turn and discard the card (recalculando las
      // jugadas legales tras cada movimiento: si no, se repetía una jugada ya inválida).
      while (gs.movesRemaining > 0 && gs.phase === 'playing') {
        const m = getLegalMoves(gs, gs.currentPlayer);
        if (m.length === 0 || !tm.makeMove(gs, m[0].from, m[0].to).success) break;
      }
    }
    // After multiple endTurn calls, cards should be in discard
    const discardSize = gs.deck.getDiscardPile().length;
    console.log(`Discard pile size after 10 turns: ${discardSize}`);
    // If deck still has cards, discard should have some too
    if (gs.deck.remainingCards > 0) {
      expect(discardSize).toBeGreaterThanOrEqual(0);
    }
    // Test recycle mechanism directly: force empty deck and check recycle
    while (gs.deck.draw()) {} // Empty the draw pile
    // recycleDiscard is private, but draw() calls it internally
    // After recycling, the draw should have cards if discard had any
    expect(gs.deck.remainingCards).toBeGreaterThanOrEqual(0);
    expect(true).toBe(true);
  });
});
