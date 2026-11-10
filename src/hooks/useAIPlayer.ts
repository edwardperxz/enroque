/**
 * useAIPlayer hook - React hook for AI move execution.
 * Carga automáticamente el modelo correcto según la dificultad
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { GameState, PlayerColor } from '../core/game-state';
import { PieceType } from '../core/piece';
import { Position } from '../core/position';
import { NeuralAIPlayer, createAIPlayer } from '../ai/neural/neural-ai-player';
import { Difficulty, AIDecision } from '../ai/types';
import { MoveValidator } from '../chess/move-validator';
import { ChessBoard } from '../core/board';

export function useAIPlayer(difficulty: Difficulty = 'medium') {
  const [isThinking, setIsThinking] = useState(false);
  const [thinkingTime, setThinkingTime] = useState(0);
  const [lastEvaluation, setLastEvaluation] = useState<number | null>(null);
  const [isNeuralLoaded, setIsNeuralLoaded] = useState(false);
  const [currentDifficulty, setCurrentDifficulty] = useState<Difficulty>(difficulty);

  const aiPlayerRef = useRef<NeuralAIPlayer>(createAIPlayer(difficulty));

  /**
   * Cargar el modelo correcto según la dificultad
   */
  useEffect(() => {
    const loadModel = async () => {
      try {
        // Intentar cargar el modelo específico para esta dificultad desde localStorage
        const weights = localStorage.getItem(`enroque-nn-${difficulty}.json`);

        if (weights) {
          await aiPlayerRef.current.loadWeights(weights);
          console.log(`[useAIPlayer] ✅ Modelo ${difficulty.toUpperCase()} cargado desde localStorage`);
          setIsNeuralLoaded(true);
        } else {
          // Si no hay modelo en localStorage, cargar el modelo pre-entrenado desde public/
          console.log(`[useAIPlayer] ℹ️ No hay modelo en localStorage. Cargando modelo pre-entrenado...`);
          try {
            const response = await fetch(`/models/difficulties/nn-${difficulty}.json`);
            const isJson = (response.headers.get('content-type') || '').includes('json');
            if (response.ok && isJson) {
              const preTrainedWeights = await response.text();
              await aiPlayerRef.current.loadWeights(preTrainedWeights);
              console.log(`[useAIPlayer] ✅ Modelo pre-entrenado ${difficulty.toUpperCase()} cargado`);
              setIsNeuralLoaded(true);
            } else {
              console.log(`[useAIPlayer] ℹ️ No hay modelo pre-entrenado. Usando red sin entrenar.`);
            }
          } catch (fetchError) {
            console.log(`[useAIPlayer] ℹ️ No se pudo cargar modelo pre-entrenado. Usando red sin entrenar.`);
          }
        }
      } catch (error) {
        console.warn('[useAIPlayer] No se pudo cargar el modelo:', error);
      }
    };

    loadModel();
  }, [difficulty]);

  /**
   * Update difficulty on the fly.
   */
  const setDifficulty = useCallback((newDifficulty: Difficulty) => {
    aiPlayerRef.current.setDifficulty(newDifficulty);
    setCurrentDifficulty(newDifficulty);
  }, []);

  /**
   * Get AI decision without applying moves.
   */
  const getAIDecision = useCallback(
    async (gameState: GameState): Promise<AIDecision> => {
      setIsThinking(true);
      const startTime = Date.now();

      try {
        const decision = await aiPlayerRef.current.selectMove(gameState);
        setThinkingTime(Date.now() - startTime);
        return decision;
      } catch (error) {
        console.error('[useAIPlayer] Error getting AI decision:', error);
        return { moves: [], shouldRescueKing: false };
      } finally {
        setIsThinking(false);
      }
    },
    []
  );

  /**
   * Execute an AI move on the game state.
   */
  const executeAIMove = useCallback(
    async (
      gameState: GameState,
      aiColor: PlayerColor
    ): Promise<{ newState: GameState; decision: AIDecision }> => {
      setIsThinking(true);
      const startTime = Date.now();

      try {
        const decision = await aiPlayerRef.current.selectMove(gameState);

        setThinkingTime(Date.now() - startTime);

        // Apply the moves to the game state
        let currentState = gameState;

        for (const aiMove of decision.moves) {
          const from = parseSquare(aiMove.from);
          const to = parseSquare(aiMove.to);

          if (!from || !to) continue;

          currentState = applyMove(
            currentState,
            aiColor,
            from,
            to,
            aiMove.promotion as PieceType | undefined
          );
        }

        setLastEvaluation(null);

        return { newState: currentState, decision };
      } catch (error) {
        console.error('[useAIPlayer] Error executing AI move:', error);
        return { newState: gameState, decision: { moves: [], shouldRescueKing: false } };
      } finally {
        setIsThinking(false);
      }
    },
    []
  );

  /**
   * Check if the AI should rescue the king.
   */
  const shouldRescueKing = useCallback((gameState: GameState): boolean => {
    return aiPlayerRef.current.shouldRescueKing(gameState);
  }, []);

  return {
    executeAIMove,
    getAIDecision,
    shouldRescueKing,
    isThinking,
    thinkingTime,
    lastEvaluation,
    setDifficulty,
    isNeuralLoaded,
    currentDifficulty
  };
}

/** Parse a square string like "e4" into a Position */
function parseSquare(square: string): Position | null {
  if (!square || square.length < 2) return null;
  const file = square[0] as Position['file'];
  const rank = parseInt(square.slice(1));
  if (file < 'a' || file > 'h' || !(rank >= 1 && rank <= 8)) return null;
  return { file, rank: rank as Position['rank'] };
}

/** Apply a move to create the next game state */
function applyMove(
  gameState: GameState,
  mover: PlayerColor,
  from: Position,
  to: Position,
  promotion?: PieceType
): GameState {
  const newBoard = new ChessBoard();
  for (const [key, piece] of gameState.board.pieces) {
    newBoard.pieces.set(key, {
      ...piece,
      position: piece.position ? { ...piece.position } : null,
    });
  }

  const piece = newBoard.getPieceAt(from);
  if (!piece) return gameState;

  const captured = newBoard.getPieceAt(to);
  if (captured) newBoard.removePiece(to);

  newBoard.removePiece(from);
  piece.position = to;
  piece.hasMoved = true;

  if (promotion) piece.type = promotion;

  newBoard.setPiece(piece, to);

  const newState: GameState = {
    ...gameState,
    board: newBoard,
    players: new Map(gameState.players),
    currentPlayer: mover === 'white' ? 'black' : 'white',
    enPassant: null,
  };

  const enemy: PlayerColor = mover === 'white' ? 'black' : 'white';
  const inCheck = MoveValidator.isKingInCheck(newBoard, enemy);
  newState.check = inCheck ? { color: enemy } : null;

  return newState;
}
