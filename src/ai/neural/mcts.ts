/**
 * Monte Carlo Tree Search (MCTS) para ENROQUE
 * Usado para generar datos de entrenamiento mediante self-play
 */

import { GameState, PlayerColor } from '../../core/game-state';
import { Position } from '../../core/position';
import { SimpleNeuralNetwork } from './neural-network';
import {
  vectorizeGameState,
  getLegalMoves,
  moveToPolicyIndex,
  policyIndexToMove
} from './state-vectorizer';
import { TurnManager } from '../../game/turn-manager';

/**
 * Configuración del MCTS
 */
export interface MCTSConfig {
  numSimulations: number; // Número de simulaciones por movimiento
  explorationConstant: number; // c_puct en AlphaGo
  temperature: number; // Temperatura para selección de movimiento
  dirichletAlpha: number; // Para agregar ruido Dirichlet en la raíz
  dirichletEpsilon: number; // Peso del ruido Dirichlet
}

export const DEFAULT_MCTS_CONFIG: MCTSConfig = {
  numSimulations: 800,
  explorationConstant: 1.5,
  temperature: 1.0,
  dirichletAlpha: 0.3,
  dirichletEpsilon: 0.25
};

/**
 * Nodo del árbol MCTS
 */
interface MCTSNode {
  state: GameState;
  parent: MCTSNode | null;
  children: Map<string, MCTSNode>; // Key: "from-to"
  visitCount: number;
  totalValue: number;
  priorProbability: number; // De la red neuronal
  legalMoves: { from: Position; to: Position }[];
  isTerminal: boolean;
  winner: PlayerColor | null;
}

/**
 * Monte Carlo Tree Search para ENROQUE
 */
export class MCTS {
  private config: MCTSConfig;
  private neuralNetwork: SimpleNeuralNetwork;
  private turnManager: TurnManager;

  constructor(
    neuralNetwork: SimpleNeuralNetwork,
    config: MCTSConfig = DEFAULT_MCTS_CONFIG
  ) {
    this.neuralNetwork = neuralNetwork;
    this.config = config;
    this.turnManager = new TurnManager();
  }

  /**
   * Ejecuta MCTS desde el estado actual y devuelve la política mejorada
   */
  search(gameState: GameState): {
    policy: number[];
    value: number;
    bestMove: { from: Position; to: Position } | null;
  } {
    const root = this.createNode(gameState, null);

    // Agregar ruido Dirichlet en la raíz para exploración
    this.addDirichletNoise(root);

    // Ejecutar simulaciones
    for (let i = 0; i < this.config.numSimulations; i++) {
      this.simulate(root);
    }

    // Extraer política de las visitas
    const policy = this.extractPolicy(root);
    const value = root.totalValue / root.visitCount;

    // Seleccionar mejor movimiento
    const bestMove = this.selectBestMove(root);

    return { policy, value, bestMove };
  }

  /**
   * Selecciona un movimiento usando la política del MCTS
   */
  selectMove(
    policy: number[],
    temperature: number = this.config.temperature
  ): { from: Position; to: Position } | null {
    if (temperature === 0) {
      // Selección determinista: argmax
      let maxIndex = -1;
      let maxValue = -Infinity;
      for (let i = 0; i < policy.length; i++) {
        if (policy[i] > maxValue) {
          maxValue = policy[i];
          maxIndex = i;
        }
      }
      return maxIndex >= 0 ? policyIndexToMove(maxIndex) : null;
    }

    // Selección estocástica con temperatura
    const adjustedPolicy = policy.map(p => Math.pow(p, 1 / temperature));
    const sum = adjustedPolicy.reduce((a, b) => a + b, 0);
    const normalized = adjustedPolicy.map(p => p / sum);

    // Muestreo
    const rand = Math.random();
    let cumulative = 0;
    for (let i = 0; i < normalized.length; i++) {
      cumulative += normalized[i];
      if (rand <= cumulative) {
        return policyIndexToMove(i);
      }
    }

    return null;
  }

  /**
   * Crea un nodo MCTS
   */
  private createNode(state: GameState, parent: MCTSNode | null): MCTSNode {
    const legalMoves = getLegalMoves(state);
    const isTerminal = state.phase === 'finished' || state.phase === 'draw' || state.phase === 'king-captured';

    return {
      state,
      parent,
      children: new Map(),
      visitCount: 0,
      totalValue: 0,
      priorProbability: 0,
      legalMoves,
      isTerminal,
      winner: state.winner
    };
  }

  /**
   * Agrega ruido Dirichlet al nodo raíz
   */
  private addDirichletNoise(node: MCTSNode): void {
    if (node.legalMoves.length === 0) return;

    // Evaluar estado con la red neuronal
    const stateVector = vectorizeGameState(node.state);
    const prediction = this.neuralNetwork.predict(stateVector);
    const { policy } = prediction;

    // Generar ruido Dirichlet
    const noise = this.sampleDirichlet(node.legalMoves.length, this.config.dirichletAlpha);

    // Mezclar prior con ruido
    for (let i = 0; i < node.legalMoves.length; i++) {
      const move = node.legalMoves[i];
      const policyIndex = moveToPolicyIndex(move.from, move.to);
      const priorProb = policy[policyIndex] || 0;
      const noisyProb = (1 - this.config.dirichletEpsilon) * priorProb +
                       this.config.dirichletEpsilon * noise[i];

      // Guardar en el nodo (usando el índice del movimiento legal)
      (node as any)[`prior_${i}`] = noisyProb;
    }
  }

  /**
   * Muestrea de una distribución Dirichlet
   */
  private sampleDirichlet(size: number, alpha: number): number[] {
    const samples: number[] = [];
    for (let i = 0; i < size; i++) {
      // Muestrear de Gamma(α, 1)
      samples.push(this.sampleGamma(alpha, 1));
    }
    const sum = samples.reduce((a, b) => a + b, 0);
    return samples.map(s => s / sum);
  }

  /**
   * Muestrea de una distribución Gamma usando el método de Marsaglia
   */
  private sampleGamma(shape: number, scale: number): number {
    if (shape < 1) {
      return this.sampleGamma(shape + 1, scale) * Math.pow(Math.random(), 1 / shape);
    }

    const d = shape - 1 / 3;
    const c = 1 / Math.sqrt(9 * d);

    while (true) {
      let x: number;
      let v: number;

      do {
        x = this.sampleGaussian();
        v = 1 + c * x;
      } while (v <= 0);

      v = v * v * v;
      const u = Math.random();

      if (u < 1 - 0.0331 * x * x * x * x) {
        return d * v * scale;
      }

      if (Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) {
        return d * v * scale;
      }
    }
  }

  /**
   * Muestrea de una distribución Gaussiana estándar
   */
  private sampleGaussian(): number {
    // Box-Muller transform
    const u1 = Math.random();
    const u2 = Math.random();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }

  /**
   * Simulación completa desde un nodo
   */
  private simulate(node: MCTSNode): void {
    const path: MCTSNode[] = [node];
    let current = node;

    // Fase de selección: bajar por el árbol usando UCB
    while (!current.isTerminal && current.children.size > 0) {
      const child = this.selectChild(current);
      if (!child) break;
      current = child;
      path.push(current);
    }

    // Fase de expansión: si no es terminal, expandir
    if (!current.isTerminal) {
      current = this.expand(current);
      path.push(current);
    }

    // Fase de simulación/evaluación: usar red neuronal
    const value = this.evaluate(current);

    // Fase de retropropagación
    this.backpropagate(path, value);
  }

  /**
   * Selecciona el mejor hijo usando UCB
   */
  private selectChild(node: MCTSNode): MCTSNode {
    let bestChild: MCTSNode | null = null;
    let bestUCB = -Infinity;

    for (const [, child] of node.children) {
      const ucb = this.computeUCB(node, child);
      if (ucb > bestUCB) {
        bestUCB = ucb;
        bestChild = child;
      }
    }

    return bestChild!;
  }

  /**
   * Calcula el valor UCB (Upper Confidence Bound)
   */
  private computeUCB(parent: MCTSNode, child: MCTSNode): number {
    const Q = child.totalValue / (child.visitCount + 1); // Valor promedio
    const U = this.config.explorationConstant *
              child.priorProbability *
              Math.sqrt(parent.visitCount) /
              (child.visitCount + 1); // Bonificación de exploración

    return Q + U;
  }

  /**
   * Expande un nodo: evalúa con la red neuronal y crea hijos
   */
  private expand(node: MCTSNode): MCTSNode {
    if (node.legalMoves.length === 0) {
      node.isTerminal = true;
      return node;
    }

    // Evaluar estado con la red neuronal
    const stateVector = vectorizeGameState(node.state);
    const prediction = this.neuralNetwork.predict(stateVector);
    const { policy } = prediction;

    // Crear hijos para todos los movimientos legales
    for (const move of node.legalMoves) {
      const key = `${move.from.file}${move.from.rank}-${move.to.file}${move.to.rank}`;

      if (node.children.has(key)) continue;

      const newState = this.simulateMove(node.state, move.from, move.to);
      const child = this.createNode(newState, node);

      // Asignar probabilidad prior de la red neuronal
      const policyIndex = moveToPolicyIndex(move.from, move.to);
      child.priorProbability = policy[policyIndex] || 0;

      node.children.set(key, child);
    }

    return node;
  }

  /**
   * Evalúa un nodo usando la red neuronal
   */
  private evaluate(node: MCTSNode): number {
    if (node.isTerminal) {
      // Estado terminal: devolver resultado real
      if (node.winner === null) return 0; // Empate
      return node.winner === node.state.currentPlayer ? 1 : -1;
    }

    // Usar red neuronal para evaluar
    const stateVector = vectorizeGameState(node.state);
    const prediction = this.neuralNetwork.predict(stateVector);
    const { value } = prediction;

    return value;
  }

  /**
   * Retropropaga el valor por el camino
   */
  private backpropagate(path: MCTSNode[], value: number): void {
    let currentValue = -value; // Invertir en cada paso

    for (let i = path.length - 1; i >= 0; i--) {
      const node = path[i];
      node.visitCount++;
      node.totalValue += currentValue;
      currentValue = -currentValue; // Invertir para el siguiente nodo
    }
  }

  /**
   * Simula un movimiento en el estado
   */
  private simulateMove(
    state: GameState,
    from: Position,
    to: Position
  ): GameState {
    // Clonar estado
    const newState: GameState = {
      ...state,
      board: state.board.clone(),
      players: new Map(state.players),
      moveHistory: [],
      captureTracker: state.captureTracker?.clone(),
      deck: state.deck
    };

    // Usar TurnManager para hacer el movimiento
    this.turnManager.makeMove(newState, from, to);

    return newState;
  }

  /**
   * Extrae la política mejorada de las visitas del MCTS
   */
  private extractPolicy(root: MCTSNode): number[] {
    const policy = new Array(4096).fill(0);

    for (const [key, child] of root.children) {
      const [fromStr, toStr] = key.split('-');
      const from = this.parsePosition(fromStr);
      const to = this.parsePosition(toStr);
      const policyIndex = moveToPolicyIndex(from, to);

      policy[policyIndex] = Math.pow(child.visitCount, 1 / this.config.temperature);
    }

    // Normalizar
    const sum = policy.reduce((a, b) => a + b, 0);
    if (sum > 0) {
      for (let i = 0; i < policy.length; i++) {
        policy[i] /= sum;
      }
    }

    return policy;
  }

  /**
   * Selecciona el mejor movimiento basado en las visitas
   */
  private selectBestMove(root: MCTSNode): { from: Position; to: Position } | null {
    let bestMove: { from: Position; to: Position } | null = null;
    let maxVisits = -1;

    for (const [key, child] of root.children) {
      if (child.visitCount > maxVisits) {
        maxVisits = child.visitCount;
        const [fromStr, toStr] = key.split('-');
        bestMove = {
          from: this.parsePosition(fromStr),
          to: this.parsePosition(toStr)
        };
      }
    }

    return bestMove;
  }

  /**
   * Parsea una posición de string a Position
   */
  private parsePosition(posStr: string): Position {
    const file = posStr[0] as Position['file'];
    const rank = parseInt(posStr[1]) as Position['rank'];
    return { file, rank };
  }
}
