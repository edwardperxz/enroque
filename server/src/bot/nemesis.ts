/**
 * Rival «némesis» de las partidas unranked: imposible de ganar, pero con partidas
 * reñidas.
 *
 * Juega con la IA más fuerte y además tiene algo más de suerte que el jugador:
 * el mazo vive en el servidor, así que al robar elige entre las primeras cartas y,
 * antes de pasar el turno, deja arriba la carta que robará el jugador. Cuánto se
 * ayuda depende del marcador (goma elástica):
 *  - si va perdiendo, mucho (elige entre más cartas y al jugador le da la peor);
 *  - igualado, un poco;
 *  - muy por delante, casi nada: un buen jugador mantiene la partida cerca y uno
 *    que mueve sin plan pierde por mucho.
 * Red de seguridad: nunca deja al jugador una carta con la que pueda comerle el
 * rey sin Wild (eso le daría la partida). Además, al principio no busca cartas que
 * le den la victoria inmediata, para que la partida dure.
 *
 * Solo dos cuentas son némesis (NEMESIS_USERNAMES) y solo en unranked.
 */

import { TurnManager, oppositeColor, fromGameState, sideOf, findKingRaid, genLegal, engineMove } from './engine.js';
import type { GameState, PlayerColor, Difficulty, EngineState, Side } from './engine.js';
import { hydrateGameState, serializeCardState, serializeGameState } from './state.js';

/** Cuentas con este comportamiento (salen de BOT_USERNAMES y solo juegan unranked). */
export const NEMESIS_USERNAMES: readonly string[] = ['ZorroDelTablero', 'Inmortal_Kasp'];
export const isNemesisName = (name: string) => NEMESIS_USERNAMES.some((n) => n.toLowerCase() === name.toLowerCase());
/**
 * Probabilidad de que una partida unranked contra bot sea contra un némesis.
 * BOT_NEMESIS_CHANCE la cambia (p. ej. 1 en pruebas para que toque siempre).
 */
const envChance = Number(process.env.BOT_NEMESIS_CHANCE);
export const NEMESIS_CHANCE = process.env.BOT_NEMESIS_CHANCE && envChance >= 0 && envChance <= 1 ? envChance : 0.25;

/** Antes de este turno no busca cartas que le den la partida ya (que dure). */
const MIN_TURN_TO_KILL = 22;
/** Ventaja (en peones) a partir de la cual «va sobrado». */
const COMFORTABLE_LEAD = 4;
/** Ventaja con la que, si es pronto, juega un nivel por debajo para alargar. */
const CRUSHING_LEAD = 10;
const SHIELD_VALUE = 3;
const PIECE_VALUE: Record<string, number> = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 0 };

const tm = new TurnManager();

/** Copia independiente del estado (misma ida y vuelta que la base de datos). */
function cloneState(gs: GameState): GameState {
  return hydrateGameState({
    boardState: serializeGameState(gs),
    cardState: serializeCardState(gs),
    currentTurn: gs.currentPlayer.toUpperCase(),
    movesRemaining: gs.movesRemaining,
  });
}

function material(gs: GameState, army: PlayerColor): number {
  let total = 0;
  for (const [, p] of gs.board.pieces) if (p.color === army) total += PIECE_VALUE[p.type] ?? 0;
  return total + (gs.players.get(army)?.savedWild ? SHIELD_VALUE : 0);
}

/** Ejército del bot ahora mismo: `botStart` es el color con el que empezó. */
export const botArmyIn = (gs: GameState, botStart: PlayerColor): PlayerColor =>
  gs.colorSwapped ? oppositeColor(botStart) : botStart;

/** Ventaja del bot en material (con el escudo), en peones. */
export function botAdvantage(gs: GameState, botStart: PlayerColor): number {
  const bot = botArmyIn(gs, botStart);
  return material(gs, bot) - material(gs, oppositeColor(bot));
}

/** ¿`attacker` puede comerse al rey rival este turno con sus jugadas? */
function kingRaid(gs: GameState, attacker: PlayerColor): boolean {
  if (gs.phase !== 'playing' || gs.currentPlayer !== attacker || gs.movesRemaining <= 0) return false;
  return !!findKingRaid(fromGameState(gs), sideOf(attacker), gs.movesRemaining);
}

/** Jugadas de preparación que se prueban antes de una incursión (abrir líneas, coronar...). */
const PREP_DEPTH = 2;

function kingGone(s: EngineState, victim: Side): boolean {
  return (victim === 1 ? s.kW : s.kB) < 0;
}

/** ¿`side` se come al rey rival con `moves` jugadas? Incursión directa o tras preparar. */
function threatens(s: EngineState, side: Side, moves: number, depth: number): boolean {
  if (moves <= 0) return false;
  if (findKingRaid(s, side, moves)) return true;
  if (depth === 0 || moves < 2) return false;
  const victim = -side as Side;
  for (const m of genLegal(s, side, false, moves)) {
    const t = engineMove(s, m);
    if (kingGone(t, victim) || threatens(t, side, moves - 1, depth - 1)) return true;
  }
  return false;
}

/** Comprobación a fondo (para la red de seguridad): ¿`attacker` puede comerse al rey este turno? */
function canTakeKing(gs: GameState, attacker: PlayerColor): boolean {
  if (gs.phase !== 'playing' || gs.currentPlayer !== attacker || gs.movesRemaining <= 0) return false;
  return threatens(fromGameState(gs), sideOf(attacker), gs.movesRemaining, PREP_DEPTH);
}

/** Estado tras robar la carta en la posición `index` del mazo (sin tocar `gs`). */
function afterDrawing(gs: GameState, index: number): GameState {
  const c = cloneState(gs);
  const cards = c.deck.getAllCards();
  const [card] = cards.splice(index, 1);
  cards.push(card); // el mazo se roba por el final
  c.deck.setCards(cards);
  tm.startTurn(c);
  return c;
}

/** Lo bueno que es el estado para quien acaba de robar (`me` = 'bot' o 'human'). */
function outcomeScore(c: GameState, me: 'bot' | 'human', botStart: PlayerColor): number {
  const bot = botArmyIn(c, botStart);
  const mine = me === 'bot' ? bot : oppositeColor(bot);
  const other = oppositeColor(mine);
  let score = material(c, mine) - material(c, other);
  if (c.phase === 'playing' && c.currentPlayer === mine && c.movesRemaining > 0) {
    score += c.movesRemaining * 1.2;
    if (kingRaid(c, mine)) score += c.players.get(other)?.savedWild ? 4 : 25;
  }
  return score;
}

/** Posición en el array del mazo de las `k` cartas de arriba (la de arriba primero). */
const topIndices = (gs: GameState, k: number): number[] => {
  const n = gs.deck.getAllCards().length;
  const out: number[] = [];
  for (let i = n - 1; i >= 0 && out.length < k; i--) out.push(i);
  return out;
};

function moveToTop(gs: GameState, index: number): void {
  const cards = gs.deck.getAllCards();
  if (index < 0 || index >= cards.length || index === cards.length - 1) return;
  const [card] = cards.splice(index, 1);
  cards.push(card);
  gs.deck.setCards(cards);
}

/**
 * Si al mazo le quedan muy pocas cartas, se recicla ya el descarte (como haría al
 * agotarse): si lo barajara el navegador del jugador, el bot no podría ordenarlo.
 */
function ensureDeck(gs: GameState, min: number): void {
  const cards = gs.deck.getAllCards();
  const discard = gs.deck.getDiscardPile();
  if (cards.length > min || discard.length === 0) return;
  const pool = [...discard];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  gs.deck.setCards([...pool, ...cards]);
  gs.deck.setDiscardPile([]);
}

/** Antes de que el bot robe: elige su carta entre las de arriba (más cuanto peor va). */
export function luckyDrawForBot(gs: GameState, botStart: PlayerColor): void {
  ensureDeck(gs, 5);
  const adv = botAdvantage(gs, botStart);
  // Muy por delante, la mitad de las veces roba lo que toque.
  if (adv > COMFORTABLE_LEAD && Math.random() < 0.5) return;
  const k = adv < -3 ? 5 : adv <= COMFORTABLE_LEAD ? 3 : 2;
  const early = gs.turnNumber < MIN_TURN_TO_KILL;

  let best = -1;
  let bestScore = -Infinity;
  for (const i of topIndices(gs, k)) {
    const c = afterDrawing(gs, i);
    let score = outcomeScore(c, 'bot', botStart);
    const bot = botArmyIn(c, botStart);
    // Pronto: nada de cartas que permitan rematar ya.
    if (early && kingRaid(c, bot) && !c.players.get(oppositeColor(bot))?.savedWild) score -= 40;
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  }
  if (best >= 0) moveToTop(gs, best);
}

/** Estado en el que el jugador va a robar, a partir del final del turno del bot. */
function humanDrawPoint(end: GameState, botStart: PlayerColor): GameState | null {
  let s = end;
  // El bot le comió el rey y el jugador tiene Wild: lo rescata y roba él.
  if (s.phase === 'king-captured' && s.kingCaptureState) {
    const victim = s.kingCaptureState.capturedKing.color;
    if (victim === botArmyIn(s, botStart) || !s.players.get(victim)?.savedWild) return null;
    s = cloneState(s);
    tm.attemptKingRescue(s);
  }
  if (s.phase !== 'playing' || s.movesRemaining > 0) return null;
  if (s.currentPlayer === botArmyIn(s, botStart)) return null;
  return s;
}

interface CardAnalysis {
  point: GameState;
  /** Por posición del mazo: con esa carta el jugador podría comerse al rey sin escudo. */
  fatal: boolean[];
  /** Por posición del mazo: lo buena que es esa carta para el jugador. */
  score: number[];
}

/** Analiza cada carta que podría robar el jugador tras el turno del bot (`end`). */
function analyzeHumanCards(end: GameState, botStart: PlayerColor): CardAnalysis | null {
  const point = humanDrawPoint(end, botStart);
  if (!point) return null;
  const deck = point.deck.getAllCards();
  const n = deck.length;
  if (n === 0) return null;
  const fatal: boolean[] = new Array(n).fill(false);
  const score: number[] = new Array(n).fill(0);
  // Cartas iguales (tipo y valor) dan el mismo resultado: se simula una vez cada clase.
  const cache = new Map<string, { fatal: boolean; score: number }>();
  for (let i = 0; i < n; i++) {
    const key = `${deck[i].type}:${deck[i].value ?? ''}`;
    let r = cache.get(key);
    if (!r) {
      const c = afterDrawing(point, i);
      const bot = botArmyIn(c, botStart);
      const human = oppositeColor(bot);
      r = {
        fatal: !c.players.get(bot)?.savedWild && canTakeKing(c, human),
        score: outcomeScore(c, 'human', botStart),
      };
      cache.set(key, r);
    }
    fatal[i] = r.fatal;
    score[i] = r.score;
  }
  return { point, fatal, score };
}

/** ¿Tras este final de turno queda en el mazo alguna carta que no le dé la partida al jugador? */
export function leavesSafeCard(end: GameState, botStart: PlayerColor): boolean {
  const a = analyzeHumanCards(end, botStart);
  return !a || a.fatal.some((f) => !f);
}

/**
 * Elige, entre `plans` (en orden de preferencia), el primero cuyo final deje una
 * carta segura; también prueba a jugar menos movimientos de cada plan (cerrar el
 * turno antes). Si ninguno lo consigue, devuelve el primero.
 */
export function safestPlan<T extends { from: string; to: string }>(
  gs: GameState,
  plans: T[][],
  botStart: PlayerColor,
  parse: (sq: string) => any
): { moves: T[]; safe: boolean } {
  for (const plan of plans) {
    for (let len = plan.length; len >= 0; len--) {
      const moves = plan.slice(0, len);
      if (leavesSafeCard(simulateTurnEnd(gs, moves, parse), botStart)) return { moves, safe: true };
    }
  }
  return { moves: plans[0] ?? [], safe: false };
}

/**
 * Deja arriba del mazo de `live` la carta que robará el jugador. `end` es cómo
 * quedará la partida al terminar el turno del bot (mismo mazo que `live`).
 */
export function rigNextHumanCard(live: GameState, end: GameState, botStart: PlayerColor): void {
  const a = analyzeHumanCards(end, botStart);
  if (!a) return;
  const { point, fatal, score } = a;

  const adv = botAdvantage(point, botStart);
  const top = topIndices(point, fatal.length);
  const safeTop = top.filter((i) => !fatal[i]);
  const worstOf = (list: number[]) => list.reduce((x, y) => (score[y] < score[x] ? y : x));

  let choice: number;
  if (safeTop.length === 0) {
    // Todas permiten rematar: la menos mala.
    choice = worstOf(top);
  } else if (adv < -3) {
    choice = worstOf(safeTop.slice(0, 4));
  } else if (adv <= COMFORTABLE_LEAD) {
    choice = Math.random() < 0.7 ? worstOf(safeTop.slice(0, 2)) : safeTop[0];
  } else {
    // Va sobrado: suerte normal (solo se evita la carta que le daría la partida).
    choice = safeTop[0];
  }
  moveToTop(live, choice);
}

/** Antes de calcular el final del turno: recicla el descarte si hace falta. */
export const prepareDeckForHuman = (live: GameState) => ensureDeck(live, 1);

/** Nivel de juego: experto, salvo cuando aplasta pronto (así la partida dura). */
export function nemesisDifficulty(gs: GameState, botStart: PlayerColor): Difficulty {
  return gs.turnNumber < MIN_TURN_TO_KILL && botAdvantage(gs, botStart) > CRUSHING_LEAD ? 'hard' : 'expert';
}

/** Antes de este turno el némesis no remata al rey sin escudo (la partida dura más). */
const MIN_TURN_TO_FINISH = 16;

/**
 * Pronto en la partida, corta el plan justo antes de la jugada que se come al rey
 * del jugador cuando ya no tiene Wild (sería el final). Parece un golpe que no vio;
 * la seguridad del bot la garantiza igualmente rigNextHumanCard.
 */
export function holdBackEarlyKill<T extends { from: string; to: string }>(
  gs: GameState,
  moves: T[],
  botStart: PlayerColor,
  parse: (sq: string) => any
): T[] {
  if (gs.turnNumber >= MIN_TURN_TO_FINISH) return moves;
  const s = cloneState(gs);
  for (let i = 0; i < moves.length; i++) {
    const from = parse(moves[i].from);
    const to = parse(moves[i].to);
    if (!from || !to) return moves.slice(0, i);
    const target = s.board.getPieceAt(to);
    const humanArmy = oppositeColor(botArmyIn(s, botStart));
    if (target?.type === 'king' && target.color === humanArmy && !s.players.get(humanArmy)?.savedWild) {
      return moves.slice(0, i);
    }
    if (!tm.makeMove(s, from, to, 'queen').success || s.phase !== 'playing') return moves;
  }
  return moves;
}

/**
 * Cómo quedará la partida tras jugar `moves` (y cerrar el turno si sobran jugadas),
 * sin tocar el estado real.
 */
export function simulateTurnEnd(gs: GameState, moves: { from: string; to: string }[], parse: (sq: string) => any): GameState {
  const s = cloneState(gs);
  const army = s.currentPlayer;
  for (const m of moves) {
    if (s.phase !== 'playing' || s.movesRemaining <= 0) break;
    const from = parse(m.from);
    const to = parse(m.to);
    if (!from || !to || !tm.makeMove(s, from, to, 'queen').success) break;
  }
  if (s.phase === 'playing' && s.currentPlayer === army && s.movesRemaining > 0) tm.endTurn(s);
  return s;
}
