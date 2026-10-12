/**
 * Script de entrenamiento para la red neuronal de ENROQUE
 * Este script ejecuta el entrenamiento completo mediante self-play
 */

import { SimpleNeuralNetwork, createDefaultConfig } from './neural-network';
import { NeuralTrainer, SelfPlayConfig, DEFAULT_SELFPLAY_CONFIG } from './self-play';

/**
 * Configuración del entrenamiento
 */
export interface TrainingConfig {
  numIterations: number;
  epochsPerIteration: number;
  selfPlayConfig?: SelfPlayConfig;
  saveInterval: number; // Guardar cada N iteraciones
}

export const DEFAULT_TRAINING_CONFIG: TrainingConfig = {
  numIterations: 20,
  epochsPerIteration: 10,
  selfPlayConfig: {
    ...DEFAULT_SELFPLAY_CONFIG,
    numGames: 50 // Menos partidas para pruebas iniciales
  },
  saveInterval: 5
};

/**
 * Entrenador principal
 */
export class TrainingScript {
  private neuralNetwork: SimpleNeuralNetwork;
  private trainer: NeuralTrainer;
  private config: TrainingConfig;

  constructor(config: TrainingConfig = DEFAULT_TRAINING_CONFIG) {
    this.config = config;
    this.neuralNetwork = new SimpleNeuralNetwork(createDefaultConfig());
    this.trainer = new NeuralTrainer(this.neuralNetwork, config.selfPlayConfig);
  }

  /**
   * Ejecuta el entrenamiento completo
   */
  async run(): Promise<void> {
    console.log('='.repeat(60));
    console.log('🧠 ENTRENAMIENTO DE RED NEURONAL - ENROQUE');
    console.log('='.repeat(60));
    console.log(`Configuración:`);
    console.log(`  - Iteraciones: ${this.config.numIterations}`);
    console.log(`  - Épocas por iteración: ${this.config.epochsPerIteration}`);
    console.log(`  - Partidas por iteración: ${this.config.selfPlayConfig?.numGames || 'default'}`);
    console.log(`  - Intervalo de guardado: ${this.config.saveInterval}`);
    console.log('='.repeat(60));

    const startTime = Date.now();

    try {
      // Entrenar
      await this.trainer.train(this.config.numIterations, this.config.epochsPerIteration);

      // Guardar modelo final
      console.log('\n[Training] Guardando modelo final...');
      await this.saveModel('final');

      const elapsed = (Date.now() - startTime) / 1000;
      console.log('\n' + '='.repeat(60));
      console.log(`✅ ENTRENAMIENTO COMPLETADO`);
      console.log(`Tiempo total: ${(elapsed / 60).toFixed(2)} minutos`);
      console.log('='.repeat(60));

    } catch (error) {
      console.error('\n❌ ERROR durante el entrenamiento:', error);
      throw error;
    }
  }

  /**
   * Guarda el modelo actual
   */
  async saveModel(tag: string): Promise<void> {
    try {
      const weights = this.neuralNetwork.saveWeights();
      const filename = `enroque-nn-${tag}.json`;

      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(filename, weights);
        console.log(`[Training] Modelo guardado: ${filename}`);
      } else {
        // En Node.js, usar fs
        const fs = require('fs');
        const path = require('path');
        const filePath = path.join(__dirname, '..', 'models', filename);

        // Crear directorio si no existe
        const dir = path.dirname(filePath);
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }

        fs.writeFileSync(filePath, weights);
        console.log(`[Training] Modelo guardado: ${filePath}`);
      }
    } catch (error) {
      console.error('[Training] Error al guardar modelo:', error);
    }
  }

  /**
   * Carga un modelo pre-entrenado
   */
  async loadModel(tag: string): Promise<boolean> {
    try {
      const filename = `enroque-nn-${tag}.json`;

      if (typeof window !== 'undefined' && window.localStorage) {
        const weights = window.localStorage.getItem(filename);
        if (weights) {
          this.neuralNetwork.loadWeights(weights);
          console.log(`[Training] Modelo cargado: ${filename}`);
          return true;
        }
      } else {
        // En Node.js, usar fs
        const fs = require('fs');
        const path = require('path');
        const filePath = path.join(__dirname, '..', 'models', filename);

        if (fs.existsSync(filePath)) {
          const weights = fs.readFileSync(filePath, 'utf8');
          this.neuralNetwork.loadWeights(weights);
          console.log(`[Training] Modelo cargado: ${filePath}`);
          return true;
        }
      }

      console.log(`[Training] No se encontró modelo: ${filename}`);
      return false;
    } catch (error) {
      console.error('[Training] Error al cargar modelo:', error);
      return false;
    }
  }

  /**
   * Obtiene la red neuronal entrenada
   */
  getNeuralNetwork(): SimpleNeuralNetwork {
    return this.neuralNetwork;
  }
}

/**
 * Ejecuta un entrenamiento rápido para pruebas
 */
export async function runQuickTraining(): Promise<void> {
  const config: TrainingConfig = {
    numIterations: 3,
    epochsPerIteration: 5,
    selfPlayConfig: {
      ...DEFAULT_SELFPLAY_CONFIG,
      numGames: 10
    },
    saveInterval: 1
  };

  const script = new TrainingScript(config);
  await script.run();
}

/**
 * Ejecuta un entrenamiento completo
 */
export async function runFullTraining(): Promise<void> {
  const config: TrainingConfig = {
    numIterations: 50,
    epochsPerIteration: 15,
    selfPlayConfig: {
      ...DEFAULT_SELFPLAY_CONFIG,
      numGames: 100
    },
    saveInterval: 10
  };

  const script = new TrainingScript(config);
  await script.run();
}

/**
 * Función principal para ejecutar desde CLI
 */
export async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const mode = args[0] || 'quick';

  console.log(`Modo de entrenamiento: ${mode}\n`);

  switch (mode) {
    case 'quick':
      await runQuickTraining();
      break;
    case 'full':
      await runFullTraining();
      break;
    default:
      console.log('Uso: node training-script.js [quick|full]');
      console.log('  quick: Entrenamiento rápido para pruebas (3 iteraciones)');
      console.log('  full: Entrenamiento completo (50 iteraciones)');
  }
}

// Ejecutar si es el script principal
if (typeof require !== 'undefined' && require.main === module) {
  main().catch(console.error);
}
