#!/usr/bin/env node
/**
 * Script de entrenamiento para ejecutar desde línea de comandos
 * Uso: node scripts/train-ai.js
 */

const path = require('path');
const fs = require('fs');

// Cambiar al directorio del proyecto
process.chdir(path.join(__dirname, '..'));

console.log('🧠 Entrenamiento de IA Neuronal para Chess-UNO');
console.log('='.repeat(60));

async function main() {
  try {
    // Importar módulos compilados
    const { SimpleNeuralNetwork, createDefaultConfig } = require('../dist/ai/neural/neural-network');
    const { NeuralTrainer, DEFAULT_SELFPLAY_CONFIG } = require('../dist/ai/neural/self-play');
    const { DEFAULT_MCTS_CONFIG } = require('../dist/ai/neural/mcts');

    console.log('✅ Módulos cargados correctamente\n');

    const config = createDefaultConfig();
    const neuralNetwork = new SimpleNeuralNetwork(config);

    console.log('📊 Configuración:');
    console.log(`   - Input: ${config.inputSize} dimensiones`);
    console.log(`   - Capas ocultas: ${config.hiddenLayers.join(' → ')}`);
    console.log(`   - Output: ${config.outputSize}\n`);

    const trainer = new NeuralTrainer(neuralNetwork, {
      numGames: 30,
      temperatureThreshold: 20,
      maxMovesPerGame: 150,
      mctsConfig: {
        ...DEFAULT_MCTS_CONFIG,
        numSimulations: 200
      }
    });

    const totalIterations = 10;
    const startTime = Date.now();

    console.log(`🚀 Iniciando entrenamiento: ${totalIterations} iteraciones\n`);

    for (let i = 0; i < totalIterations; i++) {
      console.log(`\n🔄 Iteración ${i + 1}/${totalIterations}`);
      const iterStart = Date.now();

      // Generar datos de self-play
      console.log('   🎮 Generando partidas de self-play...');
      const examples = await trainer.selfPlay.generateTrainingData();
      console.log(`   ✅ ${examples.length} ejemplos generados`);

      if (examples.length === 0) {
        console.log('   ⚠️ No se generaron ejemplos, continuando...');
        continue;
      }

      // Entrenar
      console.log('   🧠 Entrenando red neuronal...');
      const states = examples.map(e => e.stateVector);
      const policies = examples.map(e => e.policy);
      const values = examples.map(e => e.value);

      neuralNetwork.train(states, policies, values, 5);
      console.log('   ✅ Entrenamiento completado');

      const iterTime = (Date.now() - iterStart) / 1000;
      console.log(`   ⏱️ Tiempo: ${iterTime.toFixed(1)}s`);

      // Guardar progreso cada 5 iteraciones
      if ((i + 1) % 5 === 0) {
        console.log('   💾 Guardando progreso...');
        const weights = neuralNetwork.saveWeights();
        const modelsDir = path.join(__dirname, '..', 'models');

        if (!fs.existsSync(modelsDir)) {
          fs.mkdirSync(modelsDir, { recursive: true });
        }

        const filePath = path.join(modelsDir, `nn-weights-iter-${i + 1}.json`);
        fs.writeFileSync(filePath, weights);
        console.log(`   ✅ Modelo guardado: ${filePath}`);
      }
    }

    // Guardar modelo final
    console.log('\n💾 Guardando modelo final...');
    const weights = neuralNetwork.saveWeights();
    const modelsDir = path.join(__dirname, '..', 'models');

    if (!fs.existsSync(modelsDir)) {
      fs.mkdirSync(modelsDir, { recursive: true });
    }

    const finalPath = path.join(modelsDir, 'nn-weights-production.json');
    fs.writeFileSync(finalPath, weights);

    const totalTime = (Date.now() - startTime) / 1000;

    console.log('\n' + '='.repeat(60));
    console.log(`✅ ENTRENAMIENTO COMPLETADO`);
    console.log(`Tiempo total: ${(totalTime / 60).toFixed(2)} minutos`);
    console.log(`Modelo guardado: ${finalPath}`);
    console.log('🎮 La IA está lista para producción');
    console.log('='.repeat(60));

  } catch (error) {
    console.error('\n❌ ERROR:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

main();
