/**
 * Búsqueda de la IA en un worker_thread (uno compartido por todas las partidas;
 * las peticiones se atienden en orden). Si el hilo no arranca, se calcula aquí.
 */

import { Worker } from 'worker_threads';
import { fileURLToPath, pathToFileURL } from 'url';
import path from 'path';
import fs from 'fs';
import logger from '../utils/logger.js';
import { decideWithBudget } from './budget.js';
import type { AIMove, SearchInput } from './engine.js';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Tras tantas caídas seguidas se deja de lanzar el hilo y se calcula en el principal. */
const MAX_WORKER_FAILURES = 3;

/**
 * Producción: dist/bot-search-worker.js (lo genera build.mjs junto a dist/index.js).
 * Desarrollo (tsx): el .ts de esta carpeta; el hilo registra antes el loader de tsx
 * (Node no acepta `--import tsx` en el execArgv de un worker).
 */
function spawnWorker(): Worker | null {
  const built = path.join(here, 'bot-search-worker.js');
  if (fs.existsSync(built)) return new Worker(built);
  const source = path.join(here, 'search-worker.ts');
  if (!fs.existsSync(source)) return null;
  const tsxApi = import.meta.resolve('tsx/esm/api');
  const bootstrap =
    `import(${JSON.stringify(tsxApi)})` +
    `.then(({ register }) => { register(); return import(${JSON.stringify(pathToFileURL(source).href)}); })`;
  return new Worker(bootstrap, { eval: true });
}

let worker: Worker | null = null;
let workerBroken = false;
let failures = 0;
let nextId = 1;
const pending = new Map<number, { resolve: (m: AIMove[]) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (worker || workerBroken) return worker;
  try {
    const w = spawnWorker();
    if (!w) {
      workerBroken = true;
      return null;
    }
    w.on('message', (msg: { id: number; moves?: AIMove[]; error?: string }) => {
      const p = pending.get(msg.id);
      if (!p) return;
      pending.delete(msg.id);
      failures = 0;
      // Sin búsquedas pendientes el hilo no retiene el proceso (cierre limpio).
      if (pending.size === 0) w.unref();
      if (msg.error) p.reject(new Error(msg.error));
      else p.resolve(msg.moves ?? []);
    });
    let dead = false;
    // 'error' y 'exit' llegan los dos al caer: se cuenta una sola vez.
    const fail = (error: unknown) => {
      if (dead) return;
      dead = true;
      logger.error('Hilo de búsqueda del rival automático caído:', error);
      worker = null;
      if (++failures >= MAX_WORKER_FAILURES) workerBroken = true;
      for (const p of pending.values()) p.reject(new Error('worker caído'));
      pending.clear();
    };
    w.on('error', fail);
    w.on('exit', (code) => {
      if (code !== 0) fail(new Error(`exit ${code}`));
      worker = null;
    });
    w.unref();
    worker = w;
  } catch (error) {
    logger.error('No se pudo iniciar el hilo de búsqueda:', error);
    workerBroken = true;
  }
  return worker;
}

/** `budgetMs`: tope de tiempo de búsqueda (los perfiles altos piensan hasta 2,5 s). */
export async function searchTurn(input: SearchInput, budgetMs?: number): Promise<AIMove[]> {
  const w = getWorker();
  if (w) {
    try {
      return await new Promise<AIMove[]>((resolve, reject) => {
        const id = nextId++;
        pending.set(id, { resolve, reject });
        w.ref();
        w.postMessage({ id, input, budgetMs });
      });
    } catch (error) {
      logger.warn('Búsqueda en el hilo fallida, se calcula en el principal:', error);
    }
  }
  return decideWithBudget(input, budgetMs);
}
