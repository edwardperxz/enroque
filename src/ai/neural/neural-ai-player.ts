/**
 * NeuralAIPlayer - Jugador IA basado en redes neuronales
 * Reemplaza la implementación anterior de minimax con predicciones de red neuronal
 */

import { GameState, PlayerColor } from '../../core/game-state';
import { GameCard } from '../../cards/card';
import { Difficulty, AIDecision, AIMove } from '../types';
import { SimpleNeuralNetwork, createDefaultConfig } from './neural-network';
import { MCTS, DEFAULT_MCTS_CONFIG } from './mcts';
import { MercySystem, MERCY_CONFIGS } from './mercy-system';
import { TurnManager } from '../../game/turn-manager';
import { Position } from '../../core/position';

/**
 * Jugador IA basado en redes neuronales
 */
export class NeuralAIPlayer {
  private difficulty: Difficulty;
  private neuralNetwork: SimpleNeuralNetwork;
  private mcts: MCTS;
  private mercySystem: MercySystem;
  private abortController: AbortController | null = null;
  private turnManager: TurnManager;

  constructor(difficulty: Difficulty = 'medium') {
    this.difficulty = difficulty;
    this.neuralNetwork = new SimpleNeuralNetwork(createDefaultConfig());
    this.mcts = new MCTS(this.neuralNetwork, {
      ...DEFAULT_MCTS_CONFIG,
      numSimulations: MERCY_CONFIGS[difficulty].reducedSearchDepth
    });
    this.mercySystem = new MercySystem(difficulty);
    this.turnManager = new TurnManager();
  }

  /**
   * Selecciona el mejor movimiento(s) para el estado actual
   */
  async selectMove(gameState: GameState): Promise<AIDecision> {
    // Cancelar búsqueda anterior si existe
    this.abortController?.abort();
    this.abortController = new AbortController();

    try {
      // Usar setTimeout para no bloquear la UI
      await new Promise(resolve => setTimeout(resolve, 10));

      const moves: AIMove[] = [];
      let currentState = gameState;
      const numMoves = Math.min(gameState.movesRemaining || 1, 3);

      // Para cada movimiento restante en el turno
      for (let i = 0; i < numMoves; i++) {
        if (currentState.phase === 'finished' || currentState.phase === 'draw') {
          break;
        }

        // Manejar fase de captura de rey
        if (currentState.phase === 'king-captured') {
          break;
        }

        // Buscar mejor movimiento usando MCTS + red neuronal
        const { policy } = this.mcts.search(currentState);

        // Aplicar sistema de piedad
        const mercifulPolicy = this.mercySystem.applyMercyToPolicy(policy, currentState);

        // Seleccionar movimiento con temperatura ajustada
        const temperature = this.mercySystem.getAdjustedTemperature();
        const move = this.mcts.selectMove(mercifulPolicy, temperature);

        if (!move) {
          // No hay movimientos legales
          break;
        }

        // Obtener información del movimiento
        const piece = currentState.board.getPieceAt(move.from);
        if (!piece) break;

        const targetPiece = currentState.board.getPieceAt(move.to);
        const from = `${move.from.file}${move.from.rank}`;
        const to = `${move.to.file}${move.to.rank}`;

        // Determinar promoción
        let promotion: string | undefined;
        if (piece.type === 'pawn') {
          const promoRank = piece.color === 'white' ? 8 : 1;
          if (move.to.rank === promoRank) {
            promotion = 'queen';
          }
        }

        moves.push({
          from,
          to,
          pieceType: piece.type,
          captured: targetPiece?.type,
          promotion
        });

        // Simular movimiento para el siguiente ciclo
        currentState = this.simulateMoveForAI(currentState, move.from, move.to, promotion);
      }

      // Decidir si rescatar al rey
      const shouldRescueKing = this.shouldRescueKing(gameState);

      return {
        moves,
        shouldRescueKing
      };
    } catch (error) {
      console.error('[NeuralAI] Error en selectMove:', error);
      return { moves: [], shouldRescueKing: false };
    }
  }

  /**
   * Selecciona la mejor carta para jugar
   */
  selectCard(gameState: GameState, availableCards: GameCard[]): GameCard | null {
    if (availableCards.length === 0) return null;

    const aiColor: PlayerColor = gameState.currentPlayer;
    const player = gameState.players.get(aiColor);
    const inCheck = gameState.check?.color === aiColor;

    // Evaluar cada carta según el contexto
    let bestCard: GameCard | null = null;
    let bestValue = -Infinity;

    for (const card of availableCards) {
      const value = this.evaluateCard(card, player, inCheck, gameState);
      if (value > bestValue) {
        bestValue = value;
        bestCard = card;
      }
    }

    return bestCard;
  }

  /**
   * Decide si debe rescatar al rey (con sistema de piedad)
   */
  shouldRescueKing(gameState: GameState): boolean {
    return this.mercySystem.shouldRescueKingWithMercy(gameState);
  }

  /**
   * Evalúa el valor de una carta en el contexto actual
   */
  private evaluateCard(
    card: GameCard,
    player: any,
    inCheck: boolean,
    gameState: GameState
  ): number {
    let value = 0;

    switch (card.type) {
      case 'wild':
        // Wild es valioso para rescate de rey
        if (player?.savedWild) {
          value = 80; // Ya tiene escudo, usar para movimientos
        } else if (inCheck) {
          value = 200; // Guardar como escudo
        } else {
          value = 150; // Guardar como escudo
        }
        break;

      case 'reverse':
        // Reverse cambia de bando y da movimientos
        value = 60;
        if (inCheck) {
          value = 100; // Cambiar bando puede ayudar a escapar
        }
        break;

      case 'skip':
        // Skip hace perder el turno
        value = -30;
        break;

      case 'draw-two': {
        // +2 restaura piezas pero pierde turno
        const capturedCount = gameState.captureTracker.getCapturedPieces(gameState.currentPlayer).length;
        value = capturedCount >= 2 ? 60 : 20;
        break;
      }

      case 'number':
        // Más movimientos = más valor
        value = (card.value || 1) * 20;
        break;
    }

    return value;
  }

  /**
   * Simula un movimiento para obtener el siguiente estado
   */
  private simulateMoveForAI(
    gameState: GameState,
    from: Position,
    to: Position,
    promotion?: string
  ): GameState {
    const newState: GameState = {
      ...gameState,
      board: gameState.board.clone(),
      players: new Map(gameState.players),
      moveHistory: [],
      captureTracker: gameState.captureTracker?.clone(),
      deck: gameState.deck
    };

    this.turnManager.makeMove(newState, from, to, (promotion as any) || 'queen');

    return newState;
  }

  /**
   * Establece el nivel de dificultad
   */
  setDifficulty(difficulty: Difficulty): void {
    this.difficulty = difficulty;
    this.mercySystem.setDifficulty(difficulty);

    // Ajustar profundidad de búsqueda según dificultad
    this.mcts = new MCTS(this.neuralNetwork, {
      ...DEFAULT_MCTS_CONFIG,
      numSimulations: MERCY_CONFIGS[difficulty].reducedSearchDepth
    });
  }

  /**
   * Obtiene el nivel de dificultad actual
   */
  getDifficulty(): Difficulty {
    return this.difficulty;
  }

  /**
   * Carga pesos de red neuronal pre-entrenados
   */
  async loadWeights(weightsJson: string): Promise<void> {
    await this.neuralNetwork.loadWeights(weightsJson);
  }

  /**
   * Guarda los pesos actuales de la red neuronal
   */
  async saveWeights(): Promise<string> {
    return await this.neuralNetwork.saveWeights();
  }

  /**
   * Cancela la búsqueda en curso
   */
  cancelSearch(): void {
    this.abortController?.abort();
    this.abortController = null;
  }

  /**
   * Obtiene la red neuronal (para entrenamiento)
   */
  getNeuralNetwork(): SimpleNeuralNetwork {
    return this.neuralNetwork;
  }
}

/**
 * Factoría para crear jugadores IA
 */
export function createAIPlayer(difficulty: Difficulty = 'medium'): NeuralAIPlayer {
  return new NeuralAIPlayer(difficulty);
}
