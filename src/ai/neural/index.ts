/**
 * Índice de módulos de la red neuronal para ENROQUE
 */

export { SimpleNeuralNetwork, createDefaultConfig } from './neural-network';
export type { NeuralNetworkConfig } from './neural-network';

export {
  vectorizeGameState,
  getLegalMoves,
  moveToPolicyIndex,
  policyIndexToMove,
  createPolicyVector,
  positionToIndex,
  indexToPosition,
  getStateVectorSize
} from './state-vectorizer';

export { MCTS, DEFAULT_MCTS_CONFIG } from './mcts';
export type { MCTSConfig } from './mcts';

export { SelfPlay, NeuralTrainer, DEFAULT_SELFPLAY_CONFIG } from './self-play';
export type { TrainingExample, SelfPlayConfig } from './self-play';

export { MercySystem, AdaptiveMercySystem, MERCY_CONFIGS } from './mercy-system';
export type { MercyConfig } from './mercy-system';

export { NeuralAIPlayer, createAIPlayer } from './neural-ai-player';

export {
  TrainingScript,
  DEFAULT_TRAINING_CONFIG,
  runQuickTraining,
  runFullTraining,
  main as runTraining
} from './training-script';
export type { TrainingConfig } from './training-script';
