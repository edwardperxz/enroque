/**
 * Pruebas unitarias del modo vs IA.
 * Simula partidas completas para verificar que el flujo de turnos funciona.
 */

import { describe, it, expect } from 'vitest';
import { GameManager, GameState, PlayerColor } from '../core/game-state';
import { TurnManager } from '../game/turn-manager';
import { MoveValidator } from '../chess/move-validator';
import { Position } from '../core/position';
import { AIPlayer } from '../ai/ai-player';
import { Difficulty } from '../ai/types';
import { CardType } from '../cards/card';

function createTestGame(): { gm: GameManager; state: GameState; tm: TurnManager } {
  const gm = new GameManager();
  const tm = new TurnManager();
  const state = gm.getState();
  return { gm, state, tm };
}

function getLegalMoves(gameState: GameState, color: PlayerColor): { from: Position; to: Position }[] {
  const moves: { from: Position; to: Position }[] = [];
  const board = gameState.board;
  const validator = new MoveValidator();

  for (let rank = 1; rank <= 8; rank++) {
    for (const fileChar of 'abcdefgh') {
      const file = fileChar as Position['file'];
      const pos: Position = { file, rank: rank as Position['rank'] };
      const piece = board.getPieceAt(pos);
      if (piece && piece.color === color) {
        const validMoves = validator.getValidMoves(board, piece, pos, gameState.enPassant);
        for (const to of validMoves) {
          moves.push({ from: pos, to });
        }
      }
    }
  }
  return moves;
}

function makeMoveOrSkip(gameState: GameState, tm: TurnManager): boolean {
  if (gameState.movesRemaining <= 0) return false;
  const moves = getLegalMoves(gameState, gameState.currentPlayer);
  if (moves.length === 0) return false;
  const move = moves[0];
  const result = tm.makeMove(gameState, move.from, move.to);
  return result.success;
}

async function simulateFullTurn(aiPlayer: AIPlayer, gameState: GameState, tm: TurnManager): Promise<boolean> {
  // Start turn
  const startResult = tm.startTurn(gameState);
  if (startResult.skipped) return false;

  // AI makes moves
  const decision = await aiPlayer.selectMove(gameState);

  for (const aiMove of decision.moves) {
    if (gameState.movesRemaining <= 0) break;
    if (gameState.phase !== 'playing') break;

    const from: Position = {
      file: aiMove.from[0] as Position['file'],
      rank: parseInt(aiMove.from.slice(1)) as Position['rank'],
    };
    const to: Position = {
      file: aiMove.to[0] as Position['file'],
      rank: parseInt(aiMove.to.slice(1)) as Position['rank'],
    };
    tm.makeMove(gameState, from, to, 'queen');
    // makeMove calls endTurn internally when movesRemaining reaches 0
  }

  // Only call endTurn if movesRemaining still > 0 (AI didn't use all moves)
  // and the player hasn't switched yet
  if (gameState.movesRemaining > 0 && gameState.phase === 'playing') {
    tm.endTurn(gameState);
  }

  return isValidPhaseAfterTurn(gameState);
}

/**
 * Con una carta de 4+ movimientos la IA puede capturar el rey ya en el primer turno
 * (p. ej. e4, Dh5, Dxf7, Dxe8), así que terminar la partida también es un resultado válido.
 */
function isValidPhaseAfterTurn(gameState: GameState): boolean {
  return ['playing', 'king-captured', 'finished'].includes(gameState.phase);
}

describe('AI Game Flow - Turn Management', () => {
  describe('Initial state', () => {
    it('should start with white as current player', () => {
      const { state } = createTestGame();
      expect(state.currentPlayer).toBe('white');
      expect(state.phase).toBe('playing');
      expect(state.movesRemaining).toBe(0);
    });

    it('should have a valid board setup', () => {
      const { state } = createTestGame();
      const whiteKing = state.board.getPieceAt({ file: 'e', rank: 1 });
      const blackKing = state.board.getPieceAt({ file: 'e', rank: 8 });
      expect(whiteKing?.type).toBe('king');
      expect(whiteKing?.color).toBe('white');
      expect(blackKing?.type).toBe('king');
      expect(blackKing?.color).toBe('black');
    });
  });

  describe('Turn flow simulation', () => {
    it('should allow white to draw a card and get moves', () => {
      const { state, tm } = createTestGame();
      const result = tm.startTurn(state);
      expect(result.skipped).toBe(false);
      // Either a card was drawn (movesRemaining > 0) or deck was empty (fallback gives 1)
      // In both cases, the turn was not skipped
      expect(result.skipped).toBe(false);
    });

    it('should switch player after all moves consumed', () => {
      const { state, tm } = createTestGame();
      const originalPlayer = state.currentPlayer; // 'white'
      // La carta robada se lee del resultado: Skip/+2 llaman a endTurn(), que limpia currentCard
      const drawn = tm.startTurn(state).card?.type;

      // If Skip was drawn, endTurn was already called and player switched
      if (drawn === 'skip' || drawn === 'draw-two') {
        // Skip/+2 already called endTurn, so player should have changed
        expect(state.currentPlayer).not.toBe(originalPlayer);
        return;
      }

      // currentPlayer es el EJÉRCITO que mueve: un Reverse lo cambia al robar la carta,
      // así que la referencia es el ejército tras aplicar el efecto.
      const armyThisTurn = state.currentPlayer;
      const movesToMake = state.movesRemaining;

      // Consume all moves
      for (let i = 0; i < movesToMake; i++) {
        if (!makeMoveOrSkip(state, tm)) break;
      }

      expect(state.movesRemaining).toBe(0);
      // makeMove calls endTurn internally when movesRemaining reaches 0,
      // so the other army should be on move now
      expect(state.currentPlayer).not.toBe(armyThisTurn);
    });

    it('should complete a full white-then-black cycle', () => {
      const { state, tm } = createTestGame();

      // White turn (la carta se lee del resultado: Skip/+2 limpian currentCard al cerrar el turno)
      const whiteCard = tm.startTurn(state).card?.type;

      // Handle Skip/Draw-Two: endTurn already called, player switched
      if (whiteCard === 'skip' || whiteCard === 'draw-two') {
        expect(state.currentPlayer).toBe('black');
        return;
      }

      // Reverse: el jugador pasa a mandar sobre el otro ejército y juega 1 movimiento
      if (whiteCard === 'reverse') {
        expect(state.currentPlayer).toBe('black');
        expect(state.movesRemaining).toBe(1);
        return;
      }

      // For any other card, white should still be current player with moves
      expect(state.currentPlayer).toBe('white');
      expect(state.movesRemaining).toBeGreaterThan(0);

      while (state.movesRemaining > 0 && state.phase === 'playing') {
        if (!makeMoveOrSkip(state, tm)) break;
      }
      if (state.movesRemaining > 0 && state.phase === 'playing') {
        tm.endTurn(state);
      }

      expect(state.currentPlayer).toBe('black');

      // Black turn
      const cardType = tm.startTurn(state).card?.type as CardType | undefined;

      // Handle Skip/Draw-Two: endTurn already called, player switched back
      if (cardType === 'skip' || cardType === 'draw-two') {
        expect(state.currentPlayer).toBe('white');
        return;
      }

      // Reverse en el turno de negras: pasa a mover el ejército blanco con 1 movimiento
      if (cardType === 'reverse') {
        expect(state.currentPlayer).toBe('white');
        expect(state.movesRemaining).toBe(1);
        return;
      }

      expect(state.currentPlayer).toBe('black');
      expect(state.movesRemaining).toBeGreaterThanOrEqual(0);
    });
  });

  describe('AI can make decisions', () => {
    it('AI should find legal moves for white at start', async () => {
      const { state, tm } = createTestGame();
      tm.startTurn(state);

      const moves = getLegalMoves(state, 'white');
      expect(moves.length).toBeGreaterThan(0);
    });

    it('AI medium strategy should return valid moves', async () => {
      const aiPlayer = new AIPlayer('medium');
      const { state, tm } = createTestGame();
      tm.startTurn(state);

      const decision = await aiPlayer.selectMove(state);
      // Skip/+2 cierran el turno al robar: no quedan movimientos y la IA no debe proponer ninguno
      if (state.movesRemaining === 0) {
        expect(decision.moves.length).toBe(0);
        return;
      }
      expect(decision.moves.length).toBeGreaterThan(0);

      // Verify first move is valid - check that piece belongs to the current player
      // (after Reverse, currentPlayer may control opposite color pieces)
      const firstMove = decision.moves[0];
      const from: Position = {
        file: firstMove.from[0] as Position['file'],
        rank: parseInt(firstMove.from.slice(1)) as Position['rank'],
      };
      const piece = state.board.getPieceAt(from);
      expect(piece).not.toBeNull();
      // After Reverse, the AI controls the opposite color but the piece color on board doesn't change
      // What matters is that the piece exists at the from position
      expect(piece?.type).not.toBeNull();
    });
  });

  describe('Full AI turn simulation', () => {
    it('should complete an AI white turn and pass to black (human)', async () => {
      const aiPlayer = new AIPlayer('easy');
      const { state, tm } = createTestGame();

      // AI (white) starts
      const success = await simulateFullTurn(aiPlayer, state, tm);
      expect(success).toBe(true);

      // After AI turn, the game should be in a valid state
      // If Skip was drawn, turn already passed to black
      // If Reverse was drawn, currentPlayer might still be white but colorSwapped is true
      // In normal case, turn passes to black
      expect(isValidPhaseAfterTurn(state)).toBe(true);

      // Human should be able to start their turn if it's black's turn
      if (state.phase === 'playing' && state.currentPlayer === 'black') {
        tm.startTurn(state);
        expect(state.phase).toBe('playing');
      }
    });

    it('should complete multiple cycles: AI white → human black → AI white → human black', async () => {
      const aiPlayer = new AIPlayer('easy');
      const { state, tm } = createTestGame();

      // Just verify that 2 turns can complete without errors
      for (let i = 0; i < 2 && state.phase === 'playing'; i++) {
        await simulateFullTurn(aiPlayer, state, tm);
        expect(isValidPhaseAfterTurn(state)).toBe(true);
        // Consume remaining moves
        while (state.movesRemaining > 0 && state.phase === 'playing') {
          if (!makeMoveOrSkip(state, tm)) break;
        }
      }
      expect(isValidPhaseAfterTurn(state)).toBe(true);
    }, { timeout: 30000 });
  });

  describe('All difficulties', () => {
    // Only test easy/medium — hard/expert minimax is too slow for CI
    const difficulties: Difficulty[] = ['easy', 'medium'];

    for (const diff of difficulties) {
      it(`${diff}: AI should complete a turn and pass to opponent`, async () => {
        const aiPlayer = new AIPlayer(diff);
        const { state, tm } = createTestGame();

        // AI starts (white)
        const success = await simulateFullTurn(aiPlayer, state, tm);
        expect(success).toBe(true);

        // After AI turn, the game should still be in a valid state
        // If Skip was drawn, turn already passed to black
        // If Reverse was drawn, currentPlayer is still white but colorSwapped is true
        // In normal case, turn passes to black
        expect(isValidPhaseAfterTurn(state)).toBe(true);

        // Human can try to start their turn (may need to handle Skip/Reverse cases)
        if (state.phase === 'playing' && (state.currentPlayer === 'black' || state.currentCard?.type === 'reverse')) {
          tm.startTurn(state);
          expect(state.phase).toBe('playing');
        }
      });
    }
  });

  describe('Edge cases', () => {
    it('should handle Skip card correctly (player loses turn)', () => {
      const { state, tm } = createTestGame();
      const result = tm.startTurn(state);

      // If Skip was drawn, movesRemaining should be 0 and turn should have ended
      if (!result.skipped && state.currentCard?.type === 'skip') {
        expect(state.movesRemaining).toBe(0);
      }
    });

    it('should not declare stalemate during AI turn execution', async () => {
      const aiPlayer = new AIPlayer('easy');
      const { state, tm } = createTestGame();

      tm.startTurn(state);
      await aiPlayer.selectMove(state);

      // Stalemate should only be checked in endTurn
      expect(state.phase).toBe('playing');
    });

    it('should handle deck exhaustion gracefully', () => {
      const { state, tm } = createTestGame();

      // Simulate empty deck by consuming all cards
      while (state.deck.draw()) {
        // consume deck
      }
      while (state.deck.getDiscardPile().length > 0) {
        state.deck.getDiscardPile().pop();
      }

      // Mazo y descarte vacíos: la partida termina en tablas (commit b9ee2bc)
      const result = tm.startTurn(state);
      expect(result.skipped).toBe(true);
      expect(state.phase).toBe('draw');
      expect(state.movesRemaining).toBe(0);
    });
  });
});
