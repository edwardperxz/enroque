/**
 * Perfiles de búsqueda por dificultad.
 *
 * - Fácil: principiante. Juega jugada a jugada, aprovecha capturas obvias pero
 *   no ve los peligros y a veces mueve al azar.
 * - Medio: piensa su turno entero y la respuesta corta del rival, con algún
 *   desliz entre jugadas parecidas.
 * - Difícil: secuencias más anchas que Medio, respuesta del rival de hasta 3
 *   jugadas y cuenta cartas (no modela el Reverse). (Ensancharlo más
 *   apenas gana a Medio y lo dejaba casi al nivel de Experto.)
 * - Experto: todo lo anterior a máxima anchura (respuesta de hasta 5 jugadas).
 *
 * Errores explícitos (calibrados con server/scripts/ai-selfplay.ts para que
 * cada nivel gane ~60-80% al anterior y todos sean batibles): Fácil mueve al
 * azar el 30% de sus jugadas; Medio tiene un despiste (final de turno al azar)
 * el 45% de los turnos y Difícil el 20%. Experto no tiene despistes.
 *
 * Experto detecta además incursiones exactas contra el rey (raid.ts) en ataque
 * y en defensa; Medio y Difícil solo en ataque.
 */

import type { Difficulty } from '../types';
import type { SearchProfile } from './search';

export const PROFILES: Record<Difficulty, SearchProfile> = {
  easy: {
    ownBeam: 1,
    finalCandidates: 1,
    replyBeam: 1,
    replyDepth: 1,
    modelReverse: false,
    greedyOnly: true,
    randomMoveProb: 0.3,
    softmaxTemp: 160,
    timeBudgetMs: 200,
  },
  medium: {
    ownBeam: 4,
    finalCandidates: 6,
    replyBeam: 2,
    replyDepth: 2,
    modelReverse: false,
    greedyOnly: false,
    randomMoveProb: 0,
    softmaxTemp: 60,
    mistakeProb: 0.45,
    timeBudgetMs: 600,
    raidAttack: true,
  },
  hard: {
    ownBeam: 6,
    finalCandidates: 10,
    replyBeam: 3,
    replyDepth: 3,
    modelReverse: false,
    greedyOnly: false,
    randomMoveProb: 0,
    softmaxTemp: 0,
    mistakeProb: 0.2,
    timeBudgetMs: 1500,
    raidAttack: true,
    raidDefense: false,
  },
  expert: {
    ownBeam: 20,
    finalCandidates: 40,
    replyBeam: 6,
    replyDepth: 5,
    modelReverse: true,
    greedyOnly: false,
    randomMoveProb: 0,
    softmaxTemp: 0,
    timeBudgetMs: 2500,
    raidAttack: true,
    raidDefense: true,
  },
};

/** Las dificultades altas cuentan cartas (el descarte es público). */
export const CARD_COUNTING: Record<Difficulty, boolean> = {
  easy: false,
  medium: false,
  hard: true,
  expert: true,
};
