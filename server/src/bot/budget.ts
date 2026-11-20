/**
 * Búsqueda de la IA con tope de tiempo. Los rivales automáticos no necesitan los
 * 1,5-2,5 s por turno de los perfiles Difícil/Experto: con menos tiempo juegan casi
 * igual (el haz de búsqueda es el mismo) y el servidor gasta mucha menos CPU.
 */

import { decideFromInput, PROFILES } from './engine.js';
import type { AIMove, SearchInput } from './engine.js';

export function decideWithBudget(input: SearchInput, budgetMs?: number): AIMove[] {
  if (!budgetMs || budgetMs <= 0) return decideFromInput(input);
  const base = PROFILES[input.difficulty];
  return decideFromInput(input, { profile: { ...base, timeBudgetMs: Math.min(base.timeBudgetMs, budgetMs) } });
}
