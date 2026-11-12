/**
 * Perfiles de búsqueda por dificultad.
 *
 * - Fácil: principiante. Juega jugada a jugada, aprovecha capturas obvias pero
 *   no ve los peligros y a veces mueve al azar.
 * - Medio: piensa su turno entero y la respuesta corta del rival, con algún
 *   desliz entre jugadas parecidas.
 * - Difícil: secuencias más anchas que Medio, respuesta del rival de hasta 3
 *   jugadas, cuenta cartas y tiene en cuenta el Reverse. (Ensancharlo más
 *   apenas gana a Medio y lo dejaba casi al nivel de Experto.)
 * - Experto: todo lo anterior a máxima anchura (respuesta de hasta 5 jugadas).
 *
 * Difícil y Experto detectan además incursiones exactas contra el rey (raid.ts)
 * en ataque y en defensa; Medio solo en ataque.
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
    softmaxTemp: 120,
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
    softmaxTemp: 40,
    timeBudgetMs: 600,
    raidAttack: true,
  },
  hard: {
    ownBeam: 6,
    finalCandidates: 10,
    replyBeam: 3,
    replyDepth: 3,
    modelReverse: true,
    greedyOnly: false,
    randomMoveProb: 0,
    softmaxTemp: 0,
    timeBudgetMs: 1500,
    raidAttack: true,
    raidDefense: true,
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
