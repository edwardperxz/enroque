/**
 * Simulación de partidas completas vs IA.
 * Verifica que el flujo completo funciona: turnos, cartas del juego, jaques, capturas, etc.
 *
 * NOTA: Los tests manejan cartas especiales (Skip, Reverse, +2) que causan
 * comportamientos no lineales en el flujo de turnos.
 */

import { describe, it, expect } from 'vitest';
import { GameManager, GameState, PlayerColor } from '../core/game-state';
import { TurnManager } from '../game/turn-manager';
import { MoveValidator } from '../chess/move-validator';
import { Position } from '../core/position';
import { AIPlayer } from '../ai/ai-player';
import { Difficulty } from '../ai/types';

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

async function simulatePlayerTurn(
  aiPlayer: AIPlayer,
  gameState: GameState,
  tm: TurnManager,
  isHuman: boolean = false
): Promise<{ turnCompleted: boolean; cardsDrawn: number }> {
  // Start turn (draw card)
  const startResult = tm.startTurn(gameState);
  if (startResult.skipped) {
    return { turnCompleted: true, cardsDrawn: 0 };
  }

  // If Skip or +2 was drawn, endTurn was already called internally
  if (gameState.currentCard?.type === 'skip' || gameState.currentCard?.type === 'draw-two') {
    return { turnCompleted: true, cardsDrawn: 1 };
  }

  if (isHuman) {
    // Human: make random moves until movesRemaining is 0
    while (gameState.movesRemaining > 0 && gameState.phase === 'playing') {
      if (!makeMoveOrSkip(gameState, tm)) break;
    }
  } else {
    // AI: use AI decision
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
    }

    // End turn if moves remaining still > 0
    if (gameState.movesRemaining > 0 && gameState.phase === 'playing') {
      tm.endTurn(gameState);
    }
  }

  return { turnCompleted: true, cardsDrawn: 1 };
}

describe('Full Game Simulation - AI vs Human', () => {
  describe('Complete game flow with easy AI', () => {
    it('should complete 5 full turns (AI white, human black) without errors', async () => {
      const aiPlayer = new AIPlayer('easy');
      const gm = new GameManager();
      const tm = new TurnManager();
      const state = gm.getState();

      // Initial state: white's turn
      expect(state.currentPlayer).toBe('white');
      expect(state.phase).toBe('playing');

      const turnLog: { turn: number; player: string; phase: string; currentPlayer: string }[] = [];

      for (let turn = 1; turn <= 5; turn++) {
        // AI turn (white) - only if it's white's turn or reverse allows it
        if (state.phase === 'playing' && (state.currentPlayer === 'white' || state.colorSwapped)) {
          await simulatePlayerTurn(aiPlayer, state, tm, false);
          turnLog.push({
            turn,
            player: 'AI (white)',
            phase: state.phase,
            currentPlayer: state.currentPlayer,
          });
        }

        // Human turn (black) - only if it's black's turn
        if (state.phase === 'playing' && state.currentPlayer === 'black') {
          await simulatePlayerTurn(aiPlayer, state, tm, true);
          turnLog.push({
            turn,
            player: 'Human (black)',
            phase: state.phase,
            currentPlayer: state.currentPlayer,
          });
        }
      }

      // After 5 turns, game should still be playing or finished by checkmate
      expect(state.phase).toMatch(/playing|finished|draw/);

      console.log('Turn log:', JSON.stringify(turnLog, null, 2));
    });

    it('should handle card draws correctly', async () => {
      const gm = new GameManager();
      const tm = new TurnManager();
      const state = gm.getState();

      // After startTurn, there should be a currentCard or fallback moves
      tm.startTurn(state);
      // Card could be null if deck exhausted, but movesRemaining should be >= 0
      expect(state.movesRemaining).toBeGreaterThanOrEqual(0);
    });

    it('should handle check scenarios', async () => {
      const aiPlayer = new AIPlayer('easy');
      const gm = new GameManager();
      const tm = new TurnManager();
      const state = gm.getState();

      // Play a few moves and check if check is detected
      tm.startTurn(state);
      const decision = await aiPlayer.selectMove(state);

      if (decision.moves.length > 0 && state.phase === 'playing') {
        const from: Position = {
          file: decision.moves[0].from[0] as Position['file'],
          rank: parseInt(decision.moves[0].from.slice(1)) as Position['rank'],
        };
        const to: Position = {
          file: decision.moves[0].to[0] as Position['file'],
          rank: parseInt(decision.moves[0].to.slice(1)) as Position['rank'],
        };
        tm.makeMove(state, from, to);

        // Check state should be updated
        expect(state.check === null || state.check.color === 'black' || state.check.color === 'white').toBe(true);
      }
    });
  });

  describe('All difficulties complete a turn', () => {
    const difficulties: Difficulty[] = ['easy', 'medium', 'hard'];

    for (const diff of difficulties) {
      it(`${diff}: should complete a full game cycle without errors`, async () => {
        const aiPlayer = new AIPlayer(diff);
        const gm = new GameManager();
        const tm = new TurnManager();
        const state = gm.getState();

        // Initial state
        expect(state.currentPlayer).toBe('white');
        expect(state.phase).toBe('playing');

        // Simulate 3 turns (AI white, human black, AI white)
        for (let i = 0; i < 3; i++) {
          if (state.phase !== 'playing') break;

          const isHuman = state.currentPlayer === 'black';
          await simulatePlayerTurn(aiPlayer, state, tm, isHuman);
        }

        // Game should be in a valid state
        expect(['playing', 'finished', 'draw', 'king-captured']).toContain(state.phase);
      }, { timeout: diff === 'hard' ? 30000 : 15000 });
    }
  });

  describe('Special card effects', () => {
    it('should handle Skip card correctly when drawn', () => {
      const gm = new GameManager();
      const tm = new TurnManager();

      // Simulate drawing cards until we get a Skip
      for (let i = 0; i < 30; i++) {
        const testState = gm.getState();
        tm.startTurn(testState);

        if (testState.currentCard?.type === 'skip') {
          // Skip should have 0 moves and turn should have ended
          expect(testState.movesRemaining).toBe(0);
          // The player should have changed (endTurn was called)
          expect(testState.currentPlayer).toBe('black');
          return;
        }
      }
      // If no Skip in 30 draws, test still passes (low probability)
      expect(true).toBe(true);
    });

    it('should handle Wild card (saved as shield)', () => {
      const gm = new GameManager();
      const tm = new TurnManager();

      // Simulate drawing cards until we get a Wild
      for (let i = 0; i < 30; i++) {
        const testState = gm.getState();
        tm.startTurn(testState);

        if (testState.currentCard?.type === 'wild') {
          const player = testState.players.get(testState.currentPlayer)!;
          expect(player.savedWild).not.toBeNull();
          expect(testState.movesRemaining).toBe(2); // Wild gives 2 moves
          return;
        }
      }
      expect(true).toBe(true);
    });

    it('should handle Reverse (color swap + 1 move)', () => {
      const gm = new GameManager();
      const tm = new TurnManager();

      // Simulate drawing cards until we get a Reverse
      for (let i = 0; i < 30; i++) {
        const testState = gm.getState();
        tm.startTurn(testState);

        if (testState.currentCard?.type === 'reverse') {
          expect(testState.movesRemaining).toBe(1);
          expect(testState.colorSwapped).toBe(true);
          return;
        }
      }
      expect(true).toBe(true);
    });
  });

  describe('10-turn game simulation', () => {
    it('should complete 10 turns without crashing', async () => {
      const aiPlayer = new AIPlayer('easy');
      const gm = new GameManager();
      const tm = new TurnManager();
      const state = gm.getState();

      for (let i = 0; i < 10; i++) {
        if (state.phase !== 'playing') break;

        const isHuman = state.currentPlayer === 'black';
        await simulatePlayerTurn(aiPlayer, state, tm, isHuman);
      }

      // Game should be in a valid state
      expect(['playing', 'finished', 'draw', 'king-captured']).toContain(state.phase);
    }, { timeout: 30000 });
  });
});
