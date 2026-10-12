/**
 * Script de inicialización para entrenar la red neuronal
 * Este script debe ejecutarse una vez para tener un modelo pre-entrenado
 */

import { SimpleNeuralNetwork, createDefaultConfig } from './neural-network';
import { NeuralTrainer } from './self-play';
import { DEFAULT_MCTS_CONFIG } from './mcts';

/**
 * Entrena el modelo inicial para producción
 */
export async function initializeNeuralAI(): Promise<void> {
  console.log('🧠 Inicializando IA neuronal para ENROQUE...');
  console.log('='.repeat(60));

  const startTime = Date.now();

  try {
    // Crear red neuronal
    const config = createDefaultConfig();
    const neuralNetwork = new SimpleNeuralNetwork(config);

    // Configurar entrenamiento inicial (más rápido para producción)
    const trainer = new NeuralTrainer(neuralNetwork, {
      numGames: 30, // 30 partidas por iteración
      temperatureThreshold: 20,
      maxMovesPerGame: 150,
      mctsConfig: {
        ...DEFAULT_MCTS_CONFIG,
        numSimulations: 200 // Menos simulaciones para entrenar más rápido
      }
    });

    // Ejecutar 10 iteraciones de entrenamiento
    console.log('📊 Ejecutando 10 iteraciones de entrenamiento...');
    console.log('   - 30 partidas por iteración');
    console.log('   - 200 simulaciones MCTS por movimiento');
    console.log('   - Total: ~300 partidas de self-play\n');

    await trainer.train(10, 5);

    // Guardar modelo entrenado
    console.log('\n💾 Guardando modelo entrenado...');
    const weights = neuralNetwork.saveWeights();

    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem('enroque-nn-production.json', weights);
      console.log('✅ Modelo guardado en localStorage: enroque-nn-production.json');
    }

    const elapsed = (Date.now() - startTime) / 1000;
    console.log('\n' + '='.repeat(60));
    console.log(`✅ ENTRENAMIENTO COMPLETADO`);
    console.log(`Tiempo total: ${(elapsed / 60).toFixed(2)} minutos`);
    console.log('🎮 La IA está lista para usar en producción');
    console.log('='.repeat(60));

  } catch (error) {
    console.error('❌ Error durante el entrenamiento:', error);
    throw error;
  }
}

/**
 * Verifica si el modelo está entrenado
 */
export function isNeuralAITrained(): boolean {
  if (typeof window === 'undefined' || !window.localStorage) {
    return false;
  }
  return window.localStorage.getItem('enroque-nn-production.json') !== null;
}

/**
 * Carga el modelo entrenado
 */
export function loadTrainedNeuralAI(): SimpleNeuralNetwork | null {
  if (!isNeuralAITrained()) {
    return null;
  }

  try {
    const weights = window.localStorage.getItem('enroque-nn-production.json');
    if (!weights) return null;

    const config = createDefaultConfig();
    const neuralNetwork = new SimpleNeuralNetwork(config);
    neuralNetwork.loadWeights(weights);

    console.log('✅ Modelo neuronal cargado desde localStorage');
    return neuralNetwork;
  } catch (error) {
    console.error('❌ Error al cargar modelo:', error);
    return null;
  }
}

// Ejecutar automáticamente si se importa como script principal
if (typeof window !== 'undefined') {
  // Esperar a que la página cargue
  window.addEventListener('load', () => {
    // Verificar si ya está entrenado
    if (!isNeuralAITrained()) {
      console.log('🧠 Modelo no entrenado. Iniciando entrenamiento inicial...');
      // Ejecutar en background para no bloquear la UI
      setTimeout(() => {
        initializeNeuralAI().catch(console.error);
      }, 1000);
    } else {
      console.log('✅ Modelo neuronal ya entrenado y listo');
    }
  });
}
