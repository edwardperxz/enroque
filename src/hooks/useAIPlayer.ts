/**
 * useAIPlayer: decide el turno de la IA.
 *
 * La búsqueda corre en un Web Worker (src/ai/ai.worker.ts); si el navegador no
 * lo permite, se calcula en el hilo principal con el mismo motor.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { GameState } from '../core/game-state';
import { Difficulty, AIDecision, AIMove } from '../ai/types';
import { computeDecision, prepareSearchInput } from '../ai/ai-player';

type Pending = { resolve: (moves: AIMove[]) => void; reject: (e: unknown) => void };

function createWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  try {
    return new Worker(new URL('../ai/ai.worker.ts', import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
}

export function useAIPlayer(difficulty: Difficulty = 'medium') {
  const [isThinking, setIsThinking] = useState(false);
  const [thinkingTime, setThinkingTime] = useState(0);
  const difficultyRef = useRef<Difficulty>(difficulty);
  const workerRef = useRef<Worker | null>(null);
  const pendingRef = useRef(new Map<number, Pending>());
  const nextIdRef = useRef(1);

  useEffect(() => {
    difficultyRef.current = difficulty;
  }, [difficulty]);

  useEffect(() => {
    const worker = createWorker();
    workerRef.current = worker;
    const pending = pendingRef.current;
    if (worker) {
      worker.onmessage = (event: MessageEvent<{ id: number; moves?: AIMove[]; error?: string }>) => {
        const job = pending.get(event.data.id);
        if (!job) return;
        pending.delete(event.data.id);
        if (event.data.error) job.reject(new Error(event.data.error));
        else job.resolve(event.data.moves ?? []);
      };
      worker.onerror = (event) => {
        // El worker no arrancó: a partir de ahora, cálculo en el hilo principal.
        event.preventDefault();
        workerRef.current = null;
        for (const [, job] of pending) job.reject(new Error('worker'));
        pending.clear();
        worker.terminate();
      };
    }
    return () => {
      worker?.terminate();
      workerRef.current = null;
      pending.clear();
    };
  }, []);

  const runInWorker = useCallback((gameState: GameState, diff: Difficulty): Promise<AIMove[]> => {
    const worker = workerRef.current;
    if (!worker) return Promise.reject(new Error('sin worker'));
    const id = nextIdRef.current++;
    const input = prepareSearchInput(gameState, diff);
    return new Promise((resolve, reject) => {
      pendingRef.current.set(id, { resolve, reject });
      worker.postMessage({ id, input });
    });
  }, []);

  /** Decide el turno completo sin aplicarlo (la UI lo ejecuta con TurnManager). */
  const getAIDecision = useCallback(
    async (gameState: GameState): Promise<AIDecision> => {
      setIsThinking(true);
      const startTime = Date.now();
      const diff = difficultyRef.current;
      try {
        if (gameState.phase === 'playing' && gameState.movesRemaining > 0 && workerRef.current) {
          try {
            const moves = await runInWorker(gameState, diff);
            return { moves, shouldRescueKing: false };
          } catch {
            // Se cae al cálculo en el hilo principal.
          }
        }
        await new Promise(r => setTimeout(r, 0));
        return computeDecision(gameState, diff);
      } catch (error) {
        console.error('[useAIPlayer] Error al decidir el turno:', error);
        return { moves: [], shouldRescueKing: false };
      } finally {
        setThinkingTime(Date.now() - startTime);
        setIsThinking(false);
      }
    },
    [runInWorker]
  );

  const shouldRescueKing = useCallback((gameState: GameState): boolean => {
    return computeDecision(gameState, difficultyRef.current).shouldRescueKing;
  }, []);

  return {
    getAIDecision,
    shouldRescueKing,
    isThinking,
    thinkingTime,
    currentDifficulty: difficulty,
  };
}
