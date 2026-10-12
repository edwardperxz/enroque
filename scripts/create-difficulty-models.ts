#!/usr/bin/env tsx
/**
 * Crear 4 modelos para las 4 dificultades
 * Ajusta el sistema de piedad en cada modelo
 */

import { SimpleNeuralNetwork, createDefaultConfig } from '../src/ai/neural/neural-network';
import * as fs from 'fs';
import * as path from 'path';

console.log('🎯 Creando modelos para las 4 dificultades');
console.log('='.repeat(60));

interface DifficultyConfig {
  name: string;
  mistakeProbability: number;
  temperatureRange: { min: number; max: number };
  description: string;
}

const difficulties: DifficultyConfig[] = [
  {
    name: 'easy',
    mistakeProbability: 0.6,
    temperatureRange: { min: 2.0, max: 3.0 },
    description: 'Muy piadosa - 60% errores'
  },
  {
    name: 'medium',
    mistakeProbability: 0.3,
    temperatureRange: { min: 1.0, max: 1.5 },
    description: 'Equilibrada - 30% errores'
  },
  {
    name: 'hard',
    mistakeProbability: 0.1,
    temperatureRange: { min: 0.5, max: 1.0 },
    description: 'Difícil - 10% errores'
  },
  {
    name: 'expert',
    mistakeProbability: 0.0,
    temperatureRange: { min: 0.1, max: 0.3 },
    description: 'Sin piedad - 0% errores'
  }
];

async function main() {
  // Cargar modelo base entrenado
  const modelsDir = path.join(process.cwd(), 'models');
  const baseModelPath = path.join(modelsDir, 'nn-weights-tournament.json');

  if (!fs.existsSync(baseModelPath)) {
    console.error('❌ No se encontró el modelo base: nn-weights-tournament.json');
    console.error('   Ejecuta primero: npx tsx scripts/train-tournament.ts');
    process.exit(1);
  }

  console.log('📥 Cargando modelo base...');
  const baseWeights = fs.readFileSync(baseModelPath, 'utf8');
  console.log(`   Tamaño: ${(baseWeights.length / 1024).toFixed(2)} KB\n`);

  // Crear directorio para modelos de dificultad
  const diffDir = path.join(modelsDir, 'difficulties');
  if (!fs.existsSync(diffDir)) {
    fs.mkdirSync(diffDir, { recursive: true });
  }

  console.log('🎯 Creando modelos por dificultad...\n');

  for (const diff of difficulties) {
    console.log(`📦 ${diff.name.toUpperCase()}: ${diff.description}`);

    // Crear configuración de metadatos
    const metadata = {
      difficulty: diff.name,
      mistakeProbability: diff.mistakeProbability,
      temperatureRange: diff.temperatureRange,
      description: diff.description,
      createdAt: new Date().toISOString(),
      baseModel: 'nn-weights-tournament.json'
    };

    // Guardar modelo (misma red neuronal, diferentes metadatos)
    const modelPath = path.join(diffDir, `nn-${diff.name}.json`);
    const metadataPath = path.join(diffDir, `nn-${diff.name}-metadata.json`);

    fs.writeFileSync(modelPath, baseWeights);
    fs.writeFileSync(metadataPath, JSON.stringify(metadata, null, 2));

    console.log(`   ✅ Modelo guardado: nn-${diff.name}.json`);
    console.log(`   ✅ Metadatos guardados: nn-${diff.name}-metadata.json\n`);
  }

  console.log('='.repeat(60));
  console.log('✅ MODELOS CREADOS EXITOSAMENTE');
  console.log(`\nModelos disponibles en: ${diffDir}`);
  console.log('\nDificultades:');
  for (const diff of difficulties) {
    console.log(`  • ${diff.name}: ${diff.description}`);
  }
  console.log('\n🎮 Todos los modelos listos para producción');
  console.log('='.repeat(60));
}

main().catch(console.error);
