/**
 * Sistema de Self-Play para entrenar la red neuronal
 * Genera datos de entrenamiento jugando partidas completas contra sí misma
 */

import { GameState, PlayerColor } from '../../core/game-state';
import { SimpleNeuralNetwork } from './neural-network';
import { MCTS, MCTSConfig } from './mcts';
import { GameManager } from '../../core/game-state';
import { vectorizeGameState } from './state-vectorizer';
import { TurnManager } from '../../game/turn-manager';

/**
 * Ejemplo de entrenamiento: un estado, la política mejorada y el valor
 */
export interface TrainingExample {
  stateVector: number[];
  policy: number[];
  value: number; // +1 si ganó el jugador actual, -1 si perdió, 0 si empate
}

/**
 * Configuración del self-play
 */
export interface SelfPlayConfig {
  numGames: number;
  mctsConfig?: MCTSConfig;
  temperatureThreshold: number; // Después de este turno, temperatura = 0
  maxMovesPerGame: number; // Límite para evitar partidas infinitas
}

export const DEFAULT_SELFPLAY_CONFIG: SelfPlayConfig = {
  numGames: 100,
  temperatureThreshold: 30,
  maxMovesPerGame: 200
};

/**
 * Generador de datos de self-play
 */
export class SelfPlay {
  private mcts: MCTS;
  private turnManager: TurnManager;
  private config: SelfPlayConfig;

  constructor(
    neuralNetwork: SimpleNeuralNetwork,
    config: SelfPlayConfig = DEFAULT_SELFPLAY_CONFIG
  ) {
    this.mcts = new MCTS(neuralNetwork, config.mctsConfig);
    this.turnManager = new TurnManager();
    this.config = config;
  }

  /**
   * Genera ejemplos de entrenamiento jugando partidas de self-play
   */
  async generateTrainingData(): Promise<TrainingExample[]> {
    const examples: TrainingExample[] = [];

    console.log(`[SelfPlay] Generando ${this.config.numGames} partidas...`);

    for (let gameNum = 0; gameNum < this.config.numGames; gameNum++) {
      const gameExamples = await this.playGame(gameNum);
      examples.push(...gameExamples);
    }

    console.log(`[SelfPlay] Total: ${examples.length} ejemplos generados`);
    return examples;
  }

  /**
   * Juega una partida completa de self-play
   */
  private async playGame(_gameNum: number): Promise<TrainingExample[]> {
    const gameManager = new GameManager();
    const examples: TrainingExample[] = [];
    const states: { stateVector: number[]; policy: number[]; player: PlayerColor }[] = [];

    let moveCount = 0;
    let turnCount = 0;
    const maxTurns = 50; // Limitar turnos para evitar bucles infinitos

    while (moveCount < this.config.maxMovesPerGame && turnCount < maxTurns) {
      const gameState = gameManager.getState();

      // Verificar si el juego terminó
      if (gameState.phase === 'finished' || gameState.phase === 'draw') {
        break;
      }

      // Manejar fase de captura de rey
      if (gameState.phase === 'king-captured') {
        const shouldRescue = this.shouldRescueKing(gameState);
        if (shouldRescue) {
          this.turnManager.attemptKingRescue(gameState);
        } else {
          break;
        }
        continue;
      }

      // Iniciar turno (sacar carta)
      const startResult = this.turnManager.startTurn(gameState);
      if (startResult.skipped) {
        turnCount++;
        continue;
      }

      // Si no hay movimientos restantes, terminar turno
      if (gameState.movesRemaining <= 0) {
        turnCount++;
        continue;
      }

      // Jugar movimientos en este turno
      let movesThisTurn = 0;
      const maxMovesPerTurn = gameState.movesRemaining;

      while (movesThisTurn < maxMovesPerTurn && gameState.movesRemaining > 0) {
        // Verificar si el juego terminó
        if (gameState.phase !== 'playing') break;

        // Usar MCTS para encontrar la mejor política
        const { policy } = this.mcts.search(gameState);

        // Guardar ejemplo
        const stateVector = vectorizeGameState(gameState);
        states.push({
          stateVector,
          policy,
          player: gameState.currentPlayer
        });

        // Seleccionar movimiento
        const temperature = gameState.turnNumber < this.config.temperatureThreshold ? 1.0 : 0.5;
        const move = this.mcts.selectMove(policy, temperature);

        if (!move) break;

        // Hacer el movimiento
        const result = this.turnManager.makeMove(gameState, move.from, move.to, 'queen');
        if (!result.success) break;

        moveCount++;
        movesThisTurn++;

        if (gameState.phase !== 'playing') break;
      }

      turnCount++;
    }

    // Asignar valores
    const winner = gameManager.getState().winner;
    const phase = gameManager.getState().phase;

    for (const state of states) {
      let value: number;
      if (phase === 'draw') {
        value = 0;
      } else if (winner === null) {
        value = 0;
      } else if (winner === state.player) {
        value = 1;
      } else {
        value = -1;
      }

      examples.push({
        stateVector: state.stateVector,
        policy: state.policy,
        value
      });
    }

    return examples;
  }

  /**
   * Decide si debe rescatar al rey
   */
  private shouldRescueKing(gameState: GameState): boolean {
    if (gameState.phase !== 'king-captured' || !gameState.kingCaptureState) {
      return false;
    }

    const kingColor = gameState.kingCaptureState.capturedKing.color;
    const player = gameState.players.get(kingColor);

    // Siempre rescatar si es posible
    return !!player?.savedWild;
  }

  /**
   * Actualiza la red neuronal usada por el MCTS
   */
  updateNeuralNetwork(nn: SimpleNeuralNetwork): void {
    this.mcts = new MCTS(nn, this.config.mctsConfig);
  }
}

/**
 * Entrenador que combina self-play y entrenamiento de la red
 */
export class NeuralTrainer {
  private neuralNetwork: SimpleNeuralNetwork;
  public selfPlay: SelfPlay;

  constructor(neuralNetwork: SimpleNeuralNetwork, selfPlayConfig?: SelfPlayConfig) {
    this.neuralNetwork = neuralNetwork;
    this.selfPlay = new SelfPlay(neuralNetwork, selfPlayConfig);
  }

  /**
   * Ejecuta un ciclo completo de entrenamiento
   */
  async trainIteration(epochs: number = 10): Promise<{
    examplesGenerated: number;
    trainingHistory: any;
  }> {
    console.log('[Trainer] === Inicio de iteración de entrenamiento ===');

    // Generar datos de self-play
    console.log('[Trainer] Fase 1: Generando datos de self-play...');
    const examples = await this.selfPlay.generateTrainingData();

    if (examples.length === 0) {
      console.log('[Trainer] No se generaron ejemplos. Abortando.');
      return { examplesGenerated: 0, trainingHistory: null };
    }

    // Preparar datos para entrenamiento
    const states = examples.map(e => e.stateVector);
    const policies = examples.map(e => e.policy);
    const values = examples.map(e => e.value);

    // Entrenar la red neuronal
    console.log('[Trainer] Fase 2: Entrenando red neuronal...');
    const history = this.neuralNetwork.train(states, policies, values, epochs);

    console.log('[Trainer] === Iteración completada ===');

    return {
      examplesGenerated: examples.length,
      trainingHistory: history
    };
  }

  /**
   * Ejecuta múltiples iteraciones de entrenamiento
   */
  async train(numIterations: number, epochsPerIteration: number = 10): Promise<void> {
    console.log(`[Trainer] Iniciando entrenamiento: ${numIterations} iteraciones`);

    for (let i = 0; i < numIterations; i++) {
      console.log(`\n[Trainer] >>> Iteración ${i + 1}/${numIterations}`);

      const result = await this.trainIteration(epochsPerIteration);

      console.log(`[Trainer] Ejemplos generados: ${result.examplesGenerated}`);

      // Guardar progreso periódicamente
      if ((i + 1) % 5 === 0) {
        console.log(`[Trainer] Guardando progreso...`);
        this.saveProgress(i + 1);
      }
    }

    console.log('\n[Trainer] ✅ Entrenamiento completado');
  }

  /**
   * Guarda el progreso del entrenamiento
   */
  saveProgress(iteration: number): void {
    try {
      const weights = this.neuralNetwork.saveWeights();
      const filename = `nn-weights-iter-${iteration}.json`;

      // En un entorno de navegador, usar localStorage
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(filename, weights);
        console.log(`[Trainer] Pesos guardados en localStorage: ${filename}`);
      } else {
        console.log(`[Trainer] Nota: localStorage no disponible. Pesos no guardados.`);
      }
    } catch (error) {
      console.error('[Trainer] Error al guardar progreso:', error);
    }
  }

  /**
   * Carga pesos previamente guardados
   */
  loadProgress(iteration: number): boolean {
    try {
      const filename = `nn-weights-iter-${iteration}.json`;

      if (typeof window !== 'undefined' && window.localStorage) {
        const weights = window.localStorage.getItem(filename);
        if (weights) {
          this.neuralNetwork.loadWeights(weights);
          console.log(`[Trainer] Pesos cargados: ${filename}`);
          return true;
        }
      }

      console.log(`[Trainer] No se encontró archivo: ${filename}`);
      return false;
    } catch (error) {
      console.error('[Trainer] Error al cargar progreso:', error);
      return false;
    }
  }
}
