/**
 * Hilo de búsqueda del rival automático: la IA piensa hasta varios segundos por
 * turno y en el hilo principal bloquearía al servidor entero (sockets, API).
 */

import { parentPort } from 'worker_threads';
import { decideWithBudget } from './budget.js';
import type { SearchInput } from './engine.js';

parentPort?.on('message', (msg: { id: number; input: SearchInput; budgetMs?: number }) => {
  try {
    parentPort?.postMessage({ id: msg.id, moves: decideWithBudget(msg.input, msg.budgetMs) });
  } catch (error) {
    parentPort?.postMessage({ id: msg.id, error: String(error) });
  }
});
