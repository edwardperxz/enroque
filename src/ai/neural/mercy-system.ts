/**
 * Sistema de Piedad (Mercy System) para ajustar la dificultad de la IA
 * Controla qué tan "piadosa" es la máquina con el usuario
 */

import { Difficulty } from '../types';
import { GameState } from '../../core/game-state';
import { Position } from '../../core/position';
import { getLegalMoves } from './state-vectorizer';

/**
 * Configuración de piedad por nivel de dificultad
 */
export interface MercyConfig {
  /** Probabilidad de hacer un movimiento subóptimo (0-1) */
  mistakeProbability: number;

  /** Rango de temperatura para selección estocástica */
  temperatureRange: { min: number; max: number };

  /** Profundidad de búsqueda reducida (para MCTS) */
  reducedSearchDepth: number;

  /** Penalización adicional para capturas de piezas valiosas */
  capturePenalty: number;

  /** Probabilidad de ignorar amenazas al rey */
  ignoreKingThreatProbability: number;

  /** Probabilidad de no usar wild para rescate */
  ignoreRescueProbability: number;
}

/**
 * Configuraciones de piedad por dificultad
 */
export const MERCY_CONFIGS: Record<Difficulty, MercyConfig> = {
  easy: {
    mistakeProbability: 0.6,        // 60% de probabilidad de error
    temperatureRange: { min: 2.0, max: 3.0 },  // Muy alta exploración
    reducedSearchDepth: 100,         // MCTS muy limitado
    capturePenalty: 0.5,            // Penaliza capturas fuertes
    ignoreKingThreatProbability: 0.7, // 70% ignora amenazas al rey
    ignoreRescueProbability: 0.3    // 30% no rescata al rey
  },
  medium: {
    mistakeProbability: 0.3,        // 30% de probabilidad de error
    temperatureRange: { min: 1.0, max: 1.5 },
    reducedSearchDepth: 400,
    capturePenalty: 0.25,
    ignoreKingThreatProbability: 0.3,
    ignoreRescueProbability: 0.1
  },
  hard: {
    mistakeProbability: 0.1,        // 10% de probabilidad de error
    temperatureRange: { min: 0.5, max: 1.0 },
    reducedSearchDepth: 800,
    capturePenalty: 0.1,
    ignoreKingThreatProbability: 0.1,
    ignoreRescueProbability: 0.05
  },
  expert: {
    mistakeProbability: 0.0,        // Sin errores
    temperatureRange: { min: 0.1, max: 0.3 },  // Casi determinista
    reducedSearchDepth: 1600,        // Búsqueda completa
    capturePenalty: 0.0,
    ignoreKingThreatProbability: 0.0,
    ignoreRescueProbability: 0.0
  }
};

/**
 * Sistema de piedad que ajusta el comportamiento de la IA
 */
export class MercySystem {
  private config: MercyConfig;
  private difficulty: Difficulty;

  constructor(difficulty: Difficulty = 'medium') {
    this.difficulty = difficulty;
    this.config = MERCY_CONFIGS[difficulty];
  }

  /**
   * Aplica piedad a una política de movimientos
   * Introduce errores deliberados según el nivel de dificultad
   */
  applyMercyToPolicy(
    policy: number[],
    gameState: GameState
  ): number[] {
    // En modo experto, no aplicar piedad
    if (this.difficulty === 'expert') {
      return policy;
    }

    const adjustedPolicy = [...policy];

    // 1. Introducir errores aleatorios
    if (Math.random() < this.config.mistakeProbability) {
      return this.introduceRandomErrors(adjustedPolicy, gameState);
    }

    // 2. Penalizar capturas de piezas valiosas
    if (this.config.capturePenalty > 0) {
      this.penalizeStrongCaptures(adjustedPolicy, gameState);
    }

    // 3. Ignorar amenazas al rey ocasionalmente
    if (Math.random() < this.config.ignoreKingThreatProbability) {
      this.ignoreKingThreats(adjustedPolicy, gameState);
    }

    // Normalizar política
    return this.normalizePolicy(adjustedPolicy);
  }

  /**
   * Ajusta la temperatura para selección de movimiento
   */
  getAdjustedTemperature(): number {
    const { min, max } = this.config.temperatureRange;
    return min + Math.random() * (max - min);
  }

  /**
   * Decide si debe rescatar al rey (con piedad)
   */
  shouldRescueKingWithMercy(gameState: GameState): boolean {
    if (gameState.phase !== 'king-captured' || !gameState.kingCaptureState) {
      return false;
    }

    const kingColor = gameState.kingCaptureState.capturedKing.color;
    const player = gameState.players.get(kingColor);

    if (!player?.savedWild) {
      return false;
    }

    // En niveles fáciles, a veces no rescatar
    if (Math.random() < this.config.ignoreRescueProbability) {
      return false;
    }

    return true;
  }

  /**
   * Introduce errores aleatorios en la política
   * Hace que movimientos subóptimos parezcan más atractivos
   */
  private introduceRandomErrors(
    policy: number[],
    gameState: GameState
  ): number[] {
    const legalMoves = getLegalMoves(gameState);
    const errorPolicy = [...policy];

    // Seleccionar algunos movimientos legales aleatoriamente
    const numErrors = Math.ceil(legalMoves.length * 0.3); // 30% de movimientos

    for (let i = 0; i < numErrors && i < legalMoves.length; i++) {
      const move = legalMoves[Math.floor(Math.random() * legalMoves.length)];
      const policyIndex = this.moveToPolicyIndex(move.from, move.to);

      // Aumentar artificialmente la probabilidad de este movimiento
      errorPolicy[policyIndex] += 0.1;
    }

    return this.normalizePolicy(errorPolicy);
  }

  /**
   * Penaliza capturas de piezas valiosas
   * La IA "piadosa" evita comer piezas fuertes del oponente
   */
  private penalizeStrongCaptures(
    policy: number[],
    gameState: GameState
  ): void {
    const legalMoves = getLegalMoves(gameState);
    const pieceValues: Record<string, number> = {
      pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100
    };

    for (const move of legalMoves) {
      const targetPiece = gameState.board.getPieceAt(move.to);

      if (targetPiece && targetPiece.color !== gameState.currentPlayer) {
        const value = pieceValues[targetPiece.type] || 0;
        const policyIndex = this.moveToPolicyIndex(move.from, move.to);

        // Reducir probabilidad proporcional al valor de la pieza
        const penalty = (value / 100) * this.config.capturePenalty;
        policy[policyIndex] *= (1 - penalty);
      }
    }
  }

  /**
   * Ignora amenazas al rey
   * La IA no ve movimientos que defienden al rey
   */
  private ignoreKingThreats(
    policy: number[],
    gameState: GameState
  ): void {
    // Si el rey está en jaque, reducir probabilidad de movimientos defensivos
    if (gameState.check?.color === gameState.currentPlayer) {
      const legalMoves = getLegalMoves(gameState);

      for (const move of legalMoves) {
        const policyIndex = this.moveToPolicyIndex(move.from, move.to);
        // Reducir probabilidad de todos los movimientos (la IA "no ve" la amenaza)
        policy[policyIndex] *= 0.5;
      }
    }
  }

  /**
   * Normaliza la política para que sume 1
   */
  private normalizePolicy(policy: number[]): number[] {
    const sum = policy.reduce((a, b) => a + b, 0);
    if (sum > 0) {
      return policy.map(p => p / sum);
    }
    return policy;
  }

  /**
   * Convierte un movimiento a índice de política
   */
  private moveToPolicyIndex(from: Position, to: Position): number {
    const fromIndex = (from.rank - 1) * 8 + (from.file.charCodeAt(0) - 'a'.charCodeAt(0));
    const toIndex = (to.rank - 1) * 8 + (to.file.charCodeAt(0) - 'a'.charCodeAt(0));
    return fromIndex * 64 + toIndex;
  }

  /**
   * Cambia el nivel de dificultad
   */
  setDifficulty(difficulty: Difficulty): void {
    this.difficulty = difficulty;
    this.config = MERCY_CONFIGS[difficulty];
  }

  /**
   * Obtiene la configuración actual
   */
  getConfig(): MercyConfig {
    return this.config;
  }
}

/**
 * Sistema adaptativo de piedad basado en el rendimiento del jugador
 * Ajusta la dificultad dinámicamente según cómo le va al usuario
 */
export class AdaptiveMercySystem {
  private baseMercy: MercySystem;
  private recentResults: boolean[] = []; // true = ganó el jugador, false = perdió
  private readonly windowSize = 10;

  constructor(difficulty: Difficulty = 'medium') {
    this.baseMercy = new MercySystem(difficulty);
  }

  /**
   * Registra el resultado de una partida
   */
  recordResult(playerWon: boolean): void {
    this.recentResults.push(playerWon);

    // Mantener solo las últimas partidas
    if (this.recentResults.length > this.windowSize) {
      this.recentResults.shift();
    }
  }

  /**
   * Obtiene la configuración de piedad ajustada dinámicamente
   */
  getAdjustedConfig(): MercyConfig {
    if (this.recentResults.length < 5) {
      return this.baseMercy.getConfig();
    }

    // Calcular tasa de victorias
    const wins = this.recentResults.filter(r => r).length;
    const winRate = wins / this.recentResults.length;

    const baseConfig = this.baseMercy.getConfig();

    // Si el jugador gana mucho, reducir piedad (hacer más difícil)
    if (winRate > 0.7) {
      return this.reduceMercy(baseConfig);
    }

    // Si el jugador pierde mucho, aumentar piedad (hacer más fácil)
    if (winRate < 0.3) {
      return this.increaseMercy(baseConfig);
    }

    return baseConfig;
  }

  /**
   * Reduce la piedad (más difícil)
   */
  private reduceMercy(config: MercyConfig): MercyConfig {
    return {
      mistakeProbability: Math.max(0, config.mistakeProbability - 0.1),
      temperatureRange: {
        min: Math.max(0.1, config.temperatureRange.min - 0.2),
        max: Math.max(0.3, config.temperatureRange.max - 0.2)
      },
      reducedSearchDepth: Math.min(1600, config.reducedSearchDepth + 200),
      capturePenalty: Math.max(0, config.capturePenalty - 0.05),
      ignoreKingThreatProbability: Math.max(0, config.ignoreKingThreatProbability - 0.1),
      ignoreRescueProbability: Math.max(0, config.ignoreRescueProbability - 0.05)
    };
  }

  /**
   * Aumenta la piedad (más fácil)
   */
  private increaseMercy(config: MercyConfig): MercyConfig {
    return {
      mistakeProbability: Math.min(0.8, config.mistakeProbability + 0.1),
      temperatureRange: {
        min: Math.min(2.0, config.temperatureRange.min + 0.2),
        max: Math.min(3.0, config.temperatureRange.max + 0.2)
      },
      reducedSearchDepth: Math.max(50, config.reducedSearchDepth - 200),
      capturePenalty: Math.min(0.5, config.capturePenalty + 0.05),
      ignoreKingThreatProbability: Math.min(0.8, config.ignoreKingThreatProbability + 0.1),
      ignoreRescueProbability: Math.min(0.4, config.ignoreRescueProbability + 0.05)
    };
  }
}
