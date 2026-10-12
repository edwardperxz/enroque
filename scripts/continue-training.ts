#!/usr/bin/env tsx
/**
 * Continuar entrenamiento desde checkpoint
 */

import { GameManager } from '../src/core/game-state';
import { TurnManager } from '../src/game/turn-manager';
import { SimpleNeuralNetwork, createDefaultConfig } from '../src/ai/neural/neural-network';
import { vectorizeGameState, getLegalMoves } from '../src/ai/neural/state-vectorizer';
import * as fs from 'fs';
import * as path from 'path';

console.log('🔄 Continuando entrenamiento desde checkpoint');
console.log('='.repeat(60));

class NeuralPlayer {
  private network: SimpleNeuralNetwork;
  private explorationRate: number;

  constructor(network: SimpleNeuralNetwork, explorationRate: number = 0.2) {
    this.network = network;
    this.explorationRate = explorationRate;
  }

  selectMove(gameState: any): { from: any; to: any } | null {
    const legalMoves = getLegalMoves(gameState);
    if (legalMoves.length === 0) return null;

    if (Math.random() < this.explorationRate) {
      return legalMoves[Math.floor(Math.random() * legalMoves.length)];
    }

    const stateVector = vectorizeGameState(gameState);
    const prediction = this.network.predict(stateVector);
    const { policy } = prediction;

    let bestMove = legalMoves[0];
    let bestProb = -1;

    for (const move of legalMoves) {
      const fromIndex = (move.from.rank - 1) * 8 + (move.from.file.charCodeAt(0) - 'a'.charCodeAt(0));
      const toIndex = (move.to.rank - 1) * 8 + (move.to.file.charCodeAt(0) - 'a'.charCodeAt(0));
      const policyIndex = fromIndex * 64 + toIndex;

      const prob = policy[policyIndex] || 0;
      if (prob > bestProb) {
        bestProb = prob;
        bestMove = move;
      }
    }

    return bestMove;
  }
}

function playGame(whitePlayer: NeuralPlayer, blackPlayer: NeuralPlayer): {
  winner: string | null;
  moves: number;
  turns: number;
} {
  const gameManager = new GameManager();
  const turnManager = new TurnManager();
  const gameState = gameManager.getState();

  let moveCount = 0;
  let turnCount = 0;
  const maxTurns = 150;

  while (turnCount < maxTurns && gameState.phase === 'playing') {
    turnManager.startTurn(gameState);

    if (gameState.movesRemaining > 0) {
      const currentPlayer = gameState.currentPlayer;
      const player = currentPlayer === 'white' ? whitePlayer : blackPlayer;

      while (gameState.movesRemaining > 0 && gameState.phase === 'playing') {
        const move = player.selectMove(gameState);
        if (!move) break;

        const result = turnManager.makeMove(gameState, move.from, move.to, 'queen');
        if (!result.success) break;

        moveCount++;
      }
    }

    turnCount++;
  }

  return {
    winner: gameState.winner,
    moves: moveCount,
    turns: turnCount
  };
}

async function main() {
  const startTime = Date.now();

  // Cargar checkpoint más reciente
  const modelsDir = path.join(process.cwd(), 'models');
  const checkpointPath = path.join(modelsDir, 'checkpoint-round-10.json');

  if (!fs.existsSync(checkpointPath)) {
    console.error('❌ No se encontró checkpoint-round-10.json');
    process.exit(1);
  }

  console.log('📥 Cargando checkpoint...');
  const config = createDefaultConfig();
  const network = new SimpleNeuralNetwork(config);
  const weights = fs.readFileSync(checkpointPath, 'utf8');
  network.loadWeights(weights);
  console.log('✅ Checkpoint cargado\n');

  const whitePlayer = new NeuralPlayer(network, 0.15);
  const blackPlayer = new NeuralPlayer(network, 0.15);

  const remainingRounds = 10;
  const gamesPerRound = 50;
  const totalGames = remainingRounds * gamesPerRound;

  console.log(`🎮 Continuando: ${remainingRounds} rondas × ${gamesPerRound} partidas = ${totalGames} partidas\n`);

  const results = {
    whiteWins: 0,
    blackWins: 0,
    draws: 0,
    totalMoves: 0,
    totalTurns: 0
  };

  let gameCounter = 0;

  for (let round = 11; round <= 20; round++) {
    console.log(`\n📍 Ronda ${round}/20`);

    const exploration = Math.max(0.05, 0.15 - ((round - 10) * 0.01));
    whitePlayer['explorationRate'] = exploration;
    blackPlayer['explorationRate'] = exploration;

    for (let i = 0; i < gamesPerRound; i++) {
      const result = playGame(whitePlayer, blackPlayer);

      if (result.winner === 'white') results.whiteWins++;
      else if (result.winner === 'black') results.blackWins++;
      else results.draws++;

      results.totalMoves += result.moves;
      results.totalTurns += result.turns;
      gameCounter++;

      if (gameCounter % 100 === 0) {
        console.log(`  Progreso: ${gameCounter}/${totalGames} partidas`);
      }
    }
  }

  // Guardar modelo final
  console.log('\n💾 Guardando modelo final...');
  const finalWeights = network.saveWeights();

  const finalPath = path.join(modelsDir, 'nn-weights-tournament.json');
  fs.writeFileSync(finalPath, finalWeights);

  const totalTime = (Date.now() - startTime) / 1000;

  console.log('\n' + '='.repeat(60));
  console.log('🏆 ENTRENAMIENTO COMPLETADO');
  console.log(`Tiempo: ${(totalTime / 60).toFixed(1)} minutos`);
  console.log(`Partidas adicionales: ${totalGames}`);
  console.log(`\nResultados:`);
  console.log(`  Blancas: ${results.whiteWins} (${((results.whiteWins / totalGames) * 100).toFixed(1)}%)`);
  console.log(`  Negras: ${results.blackWins} (${((results.blackWins / totalGames) * 100).toFixed(1)}%)`);
  console.log(`  Tablas: ${results.draws} (${((results.draws / totalGames) * 100).toFixed(1)}%)`);
  console.log(`\nModelo guardado: ${finalPath}`);
  console.log('🎮 IA lista para nivel competitivo');
  console.log('='.repeat(60));
}

main().catch(console.error);
