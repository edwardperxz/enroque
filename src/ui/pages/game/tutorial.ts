/**
 * Tutorial de la primera partida sin cuenta (/probar).
 *
 * La partida empieza siempre igual: el mazo viene preparado y la IA juega un
 * guion fijo hasta que el jugador usa su Wild. A partir de ahí es una partida
 * normal contra la IA.
 *
 * Guion:
 *   1. Jugador (blancas) roba un 2: peón e2-e4 y caballo b1-c3.
 *   2. IA roba un Skip: pierde el turno.
 *   3. Jugador roba un Reverse: pasa a las negras con 1 movimiento, e7-e5.
 *   4. IA (ahora blancas) roba un 4: d3, Dh5, Dxf7, Dxe8 — captura al rey.
 *   5. Jugador usa su Wild: el rey vuelve y la dama atacante desaparece.
 *
 * Después la partida es libre, salvo las dos cartas siguientes: tras el rescate
 * el turno sigue siendo del jugador, que roba un +2 (el caballo lo explica), y
 * luego la IA roba un 1 (no le alcanza para capturar al rey, que ya no tiene Wild).
 * El ataque abre con d3 y no con Ac4 a propósito: el alfil en c4 dejaba Axf7+
 * y Axe8, dos jugadas para ganar nada más acabar el tutorial.
 *
 * El paso actual se deduce del estado de la partida (historial, carta, turno),
 * así que no hay un estado paralelo que se pueda desincronizar.
 */

import type { GameState, PlayerColor } from '../../../core/game-state';
import type { GameDeck } from '../../../cards/deck';
import type { GameCard } from '../../../cards/card';

const DONE_KEY = 'enroque-tutorial-done';

export const isTutorialDone = (): boolean => {
  try {
    return localStorage.getItem(DONE_KEY) === '1';
  } catch {
    return false;
  }
};

export const markTutorialDone = (): void => {
  try {
    localStorage.setItem(DONE_KEY, '1');
  } catch {
    /* sin almacenamiento: el tutorial se repetirá, no pasa nada */
  }
};

/** Cartas del guion en el orden en que se roban. */
const SCRIPT_CARDS: ((c: GameCard) => boolean)[] = [
  (c) => c.type === 'number' && c.value === 2,
  (c) => c.type === 'skip',
  (c) => c.type === 'reverse',
  (c) => c.type === 'number' && c.value === 4,
  (c) => c.type === 'draw-two',
  (c) => c.type === 'number' && c.value === 1,
];

/** Coloca en lo alto del mazo (se roba con pop) las cartas del guion. */
export const rigTutorialDeck = (deck: GameDeck): void => {
  const rest = deck.getAllCards();
  const picked: GameCard[] = [];
  for (const match of SCRIPT_CARDS) {
    const idx = rest.findIndex(match);
    if (idx >= 0) picked.push(rest.splice(idx, 1)[0]);
  }
  // pop() saca el último: el primer robo debe quedar al final.
  deck.setCards([...rest, ...picked.reverse()]);
};

export type TutorialStep =
  | 'draw'
  | 'pawn'
  | 'knight'
  | 'aiTurn'
  | 'skip'
  | 'reverse'
  | 'aiTurn2'
  | 'attack'
  | 'rescue'
  | 'free';

/** Tiempo de lectura tras la última frase de un diálogo antes de que siga la partida. */
export const TUTOR_READ_MS = 2800;
/**
 * Cuánto se queda cada frase antes de que entre la siguiente: según su largo
 * (ritmo de lectura), para que nada pase de golpe.
 */
export const tutorLineMs = (line: string): number => Math.min(4500, Math.max(1400, line.length * 50));

/** Momento (ms desde que empieza el diálogo) en que aparece cada frase. */
export const tutorLineTimes = (lines: string[]): number[] => {
  const times: number[] = [];
  let at = 0;
  for (const line of lines) {
    times.push(at);
    at += tutorLineMs(line);
  }
  return times;
};

/** Paso visible ("paso X de N") de cada momento del guion. */
export const TUTORIAL_PROGRESS: Partial<Record<TutorialStep, number>> = {
  draw: 1,
  pawn: 2,
  knight: 2,
  aiTurn: 3,
  skip: 3,
  reverse: 4,
  aiTurn2: 5,
  attack: 5,
  rescue: 6,
};
export const TUTORIAL_PROGRESS_TOTAL = 6;

/** Pasos en los que el jugador tiene que hacer algo (la última frase es la orden). */
export const TUTORIAL_ACTION_STEPS: TutorialStep[] = ['draw', 'pawn', 'knight', 'skip', 'reverse', 'rescue'];

/** Jugada que se espera del jugador en cada paso (el resto queda bloqueado). */
export const TUTORIAL_MOVES: Partial<Record<TutorialStep, { from: string; to: string }>> = {
  pawn: { from: 'e2', to: 'e4' },
  knight: { from: 'b1', to: 'c3' },
  reverse: { from: 'e7', to: 'e5' },
};

/** Los 4 movimientos de la IA con el 4: termina capturando al rey. */
export const TUTORIAL_AI_ATTACK = [
  { from: 'd2', to: 'd3', pieceType: 'pawn' },
  { from: 'd1', to: 'h5', pieceType: 'queen' },
  { from: 'h5', to: 'f7', pieceType: 'queen' },
  { from: 'f7', to: 'e8', pieceType: 'queen' },
];

/**
 * Paso del tutorial según el estado. null = fuera de guion (la partida se
 * desvió o ya es libre sin nada que decir).
 */
export const getTutorialStep = (gs: GameState | null, human: PlayerColor): TutorialStep | null => {
  if (!gs) return null;
  const h = gs.moveHistory;
  if (h.some((m) => m.kind === 'rescue')) return 'free';
  if (gs.phase === 'king-captured') {
    return gs.kingCaptureState?.capturedKing.color === human ? 'rescue' : null;
  }
  if (gs.phase !== 'playing') return null;

  const humanTurn = gs.currentPlayer === human;
  const card = gs.currentCard;
  switch (h.length) {
    case 0:
      if (!card && humanTurn) return 'draw';
      if (card?.value === 2 && gs.movesRemaining === 2) return 'pawn';
      return null;
    case 1:
      return humanTurn && gs.movesRemaining === 1 ? 'knight' : null;
    case 2:
      return humanTurn ? null : 'aiTurn';
    case 3:
      return h[2].kind === 'skip' && humanTurn && !card ? 'skip' : null;
    case 4:
      return h[3].kind === 'reverse' && humanTurn && gs.movesRemaining === 1 ? 'reverse' : null;
    case 5:
    case 6:
    case 7:
    case 8:
      if (humanTurn) return null;
      if (h.length === 5 && !card) return 'aiTurn2';
      return 'attack';
    default:
      return null;
  }
};
