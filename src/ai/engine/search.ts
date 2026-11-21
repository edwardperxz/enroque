/**
 * Búsqueda de la IA de ENROQUE.
 *
 * Un turno no es una jugada: la carta da 1-5 jugadas seguidas del mismo bando,
 * durante las cuales el rival no responde. Por eso:
 *
 *  1. El turno propio se explora como una SECUENCIA (búsqueda en haz): un jaque
 *     con jugadas de sobra es un rey comido, una pieza atacada con jugadas de
 *     sobra es una pieza ganada, se puede atacar y retirarse en el mismo turno...
 *  2. La respuesta del rival depende de la carta que robe, que es azar. Se
 *     calcula la esperanza (expectimax) sobre las cartas que quedan en el mazo:
 *     cartas de 1-5 jugadas, Wild (2 jugadas y quizá escudo), Skip (no mueve),
 *     +2 (recupera piezas) y Reverse (¡pasa a mandar sobre NUESTRO ejército!).
 *  3. Comer a un rey con escudo no gana: el rival lo rescata, el atacante
 *     desaparece y quien atacó repite turno. El jaque mate no gana: decide la carta del rival.
 */

import {
  EngineState, Side, genLegal, makeMove, endTurn, positionKey, cloneState,
} from './board';
import { findKingRaid, Raid } from './raid';
import { analyze, scoreFor, terminalScore, pieceValues, EvalWeights, WEIGHTS, WIN } from './evaluate';

export interface CardDistribution {
  /** Probabilidad de una carta numérica de m jugadas (índices 1-5). */
  num: number[];
  wild: number;
  reverse: number;
  skip: number;
  drawTwo: number;
}

/** Composición del mazo (src/cards/deck.ts): 42 cartas. */
export const DECK_COUNTS = { num: [0, 8, 8, 4, 4, 4], wild: 2, reverse: 4, skip: 4, drawTwo: 4 };

export function distributionFromCounts(c: typeof DECK_COUNTS): CardDistribution {
  const total = c.num.reduce((a, x) => a + x, 0) + c.wild + c.reverse + c.skip + c.drawTwo;
  if (total === 0) return distributionFromCounts(DECK_COUNTS);
  return {
    num: c.num.map(x => x / total),
    wild: c.wild / total,
    reverse: c.reverse / total,
    skip: c.skip / total,
    drawTwo: c.drawTwo / total,
  };
}

export const FULL_DECK_DISTRIBUTION = distributionFromCounts(DECK_COUNTS);

export interface SearchProfile {
  /** Secuencias que se conservan en cada paso del turno propio. */
  ownBeam: number;
  /** Finales de turno que se evalúan a fondo con la respuesta del rival. */
  finalCandidates: number;
  /** Haz y profundidad de la respuesta del rival. */
  replyBeam: number;
  replyDepth: number;
  /** Modelar el Reverse del rival (manda sobre nuestro ejército 1 jugada). */
  modelReverse: boolean;
  /** Sin respuesta del rival: elige jugada a jugada (nivel fácil). */
  greedyOnly: boolean;
  /** Probabilidad de jugar una jugada al azar (por jugada). */
  randomMoveProb: number;
  /** Temperatura (cp) para elegir entre candidatos; 0 = siempre el mejor. */
  softmaxTemp: number;
  /**
   * Probabilidad (por turno) de un despiste: en vez del mejor final de turno
   * juega uno cualquiera de los candidatos evaluados. Es el «error humano»
   * explícito de las dificultades bajas para que siempre se les pueda ganar.
   */
  mistakeProb?: number;
  /** Tiempo máximo orientativo por turno. */
  timeBudgetMs: number;
  /** Buscar incursiones de una pieza hasta el rey rival en el turno propio. */
  raidAttack?: boolean;
  /** Tener en cuenta las incursiones del rival contra nuestro rey. */
  raidDefense?: boolean;
}

/** Probabilidad de que el rival robe una carta con al menos `n` jugadas. */
export function probAtLeast(dist: CardDistribution, n: number): number {
  let p = 0;
  for (let m = Math.max(1, n); m <= 5; m++) p += dist.num[m];
  if (n <= 2) p += dist.wild;
  // El Reverse no cuenta: el rival jugaría con nuestro ejército.
  return p;
}

interface Candidate {
  s: EngineState;
  moves: number[];
  rank: number;
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class TurnSearch {
  private deadline = Infinity;

  constructor(
    private profile: SearchProfile,
    private w: EvalWeights = WEIGHTS,
    private rng: () => number = Math.random
  ) {}

  /**
   * Elige la secuencia de jugadas del turno. `movesAvailable` = jugadas que da
   * la carta; hay que usarlas todas mientras queden jugadas legales.
   */
  chooseTurn(s0: EngineState, movesAvailable: number, dist: CardDistribution): number[] {
    if (movesAvailable <= 0) return [];
    this.deadline = now() + this.profile.timeBudgetMs;
    if (this.profile.greedyOnly) return this.greedyTurn(s0, movesAvailable);

    const me = s0.stm;
    let raid: Raid | null = null;
    if (this.profile.raidAttack) {
      raid = findKingRaid(s0, me, movesAvailable);
      if (raid && raid.end.result === me) return raid.moves;
    }
    const finals = this.ownTurnCandidates(s0, movesAvailable);
    if (raid) {
      // Rey con escudo: comerlo le quita el Wild y repetimos turno (lo valora la búsqueda).
      finals.push({ s: raid.end, moves: raid.moves, rank: scoreFor(analyze(raid.end, this.w), me, me) + this.w.tempo });
    }
    if (finals.length === 0) return [];

    // Victoria inmediata: la más corta.
    const wins = finals.filter(c => c.s.result === me).sort((a, b) => a.moves.length - b.moves.length);
    if (wins.length > 0) return wins[0].moves;

    if (this.profile.raidDefense) {
      // Que una defensa "fea" (cerrar la ruta de una incursión) no se quede
      // fuera de los candidatos: se penaliza el final que deja el rey al alcance.
      for (const c of finals) {
        if (c.s.result !== 0 || c.s.rescueBy !== 0) continue;
        const raid = findKingRaid(c.s, -me as Side, 5);
        if (!raid) continue;
        const p = probAtLeast(dist, raid.moves.length);
        const loss = raid.end.result !== 0 ? WIN : this.w.wild + this.w.tempo;
        c.rank -= p * loss;
      }
    }

    finals.sort((a, b) => b.rank - a.rank);
    // Despiste: un final de turno cualquiera (no una victoria inmediata, que ya se jugó arriba).
    const mp = this.profile.mistakeProb ?? 0;
    if (mp > 0 && finals.length > 1 && this.rng() < mp) {
      return finals[Math.floor(this.rng() * finals.length)].moves;
    }
    const pool = finals.slice(0, Math.max(1, this.profile.finalCandidates));

    const scored: { c: Candidate; v: number }[] = [];
    for (const c of pool) {
      if (scored.length > 0 && now() > this.deadline) break;
      scored.push({ c, v: this.valueAfterTurn(c.s, me, dist) });
    }

    return this.pick(scored).moves;
  }

  /** Valor (desde `me`) de terminar el turno en `s`. */
  private valueAfterTurn(s: EngineState, me: Side, dist: CardDistribution): number {
    if (s.result !== 0) return terminalScore(s, me);
    if (s.rescueBy === me) {
      // Comimos un rey con escudo: lo pierde, perdemos el atacante y repetimos turno.
      return scoreFor(analyze(s, this.w), me, me) + this.w.tempo;
    }
    const t = endTurn(s);
    if (t.result !== 0) return terminalScore(t, me);
    return this.expectReply(t, me, dist);
  }

  /** Esperanza sobre la carta del rival (t.stm = rival). */
  private expectReply(t: EngineState, me: Side, dist: CardDistribution): number {
    const opp = t.stm;
    const w = this.w;
    const D = Math.max(1, Math.min(5, this.profile.replyDepth));
    const best = this.replyBest(t, D);
    // Incursión exacta contra nuestro rey: con m ≥ L jugadas el rival la tiene.
    let raidLen = Infinity;
    let raidValue = -Infinity;
    if (this.profile.raidDefense) {
      const raid = findKingRaid(t, opp, 5);
      if (raid) {
        raidLen = raid.moves.length;
        raidValue = raid.end.result === opp
          ? WIN
          : scoreFor(analyze(raid.end, w), opp, opp) + w.tempo;
      }
    }
    const atDepth = (m: number) => Math.max(best[Math.min(m, D)], m >= raidLen ? raidValue : -Infinity);

    let value = 0;
    let total = 0;
    for (let m = 1; m <= 5; m++) {
      const p = dist.num[m];
      if (p <= 0) continue;
      value += p * -atDepth(m);
      total += p;
    }

    if (dist.wild > 0) {
      const oppHasWild = opp === 1 ? t.wildW : t.wildB;
      value += dist.wild * -(atDepth(2) + (oppHasWild ? 0 : w.wild));
      total += dist.wild;
    }

    const a = analyze(t, w);
    // Skip: el rival pierde el turno y volvemos a mover nosotros.
    const meNext = scoreFor(a, me, me);
    if (dist.skip > 0) {
      value += dist.skip * meNext;
      total += dist.skip;
    }
    // +2: el rival recupera sus dos últimas piezas comidas y pasa el turno.
    // Si no tiene piezas comidas, el +2 le da 2 jugadas (como un 2).
    if (dist.drawTwo > 0) {
      const vals = pieceValues(w);
      const list = opp === 1 ? t.capW : t.capB;
      if (list.length === 0) {
        value += dist.drawTwo * -atDepth(2);
        total += dist.drawTwo;
      } else {
      let restored = 0;
      for (let i = Math.max(0, list.length - 2); i < list.length; i++) restored += vals[list[i]];
      value += dist.drawTwo * (meNext - restored * (1 - w.restore));
      total += dist.drawTwo;
      }
    }
    // Reverse: el rival pasa a mandar sobre nuestro ejército (1 jugada) y
    // nosotros sobre el suyo.
    if (dist.reverse > 0) {
      let v: number;
      if (this.profile.modelReverse) {
        const swapped = cloneState(t);
        swapped.stm = me;
        swapped.epBy = 0;
        swapped.epTarget = -1;
        swapped.epVictim = -1;
        const ourArmyBest = this.replyBest(swapped, 1)[1];
        v = -ourArmyBest;
      } else {
        v = -atDepth(1);
      }
      value += dist.reverse * v;
      total += dist.reverse;
    }

    return total > 0 ? value / total : meNext;
  }

  /**
   * Mejor resultado (desde quien mueve en `t`) jugando exactamente d jugadas,
   * para d = 1..D. Un final anticipado (rey comido) vale para cartas largas.
   */
  private replyBest(t: EngineState, D: number): number[] {
    const mover = t.stm;
    const other = -mover as Side;
    const w = this.w;
    const best = new Array<number>(D + 1).fill(-Infinity);
    let carry = -Infinity;
    let beam: EngineState[] = [t];

    for (let d = 1; d <= D; d++) {
      let levelBest = carry;
      const next: { s: EngineState; rank: number }[] = [];
      const seen = new Set<string>();

      for (const node of beam) {
        // Jugadas que le quedan al rival (con la carta más larga que se mira).
        const legal = genLegal(node, node.stm, false, D - d + 1);
        if (legal.length === 0) {
          const v = scoreFor(analyze(node, w), mover, other);
          if (v > carry) carry = v;
          if (v > levelBest) levelBest = v;
          continue;
        }
        for (let i = 0; i < legal.length; i++) {
          const c = makeMove(node, legal[i]);
          if (c.result !== 0 || c.rescueBy !== 0) {
            const v = c.result !== 0
              ? terminalScore(c, mover)
              : scoreFor(analyze(c, w), mover, mover) + w.tempo;
            if (v > carry) carry = v;
            if (v > levelBest) levelBest = v;
            continue;
          }
          const a = analyze(c, w);
          const leaf = scoreFor(a, mover, other);
          if (leaf > levelBest) levelBest = leaf;
          if (d < D) {
            const key = positionKey(c);
            if (seen.has(key)) continue;
            seen.add(key);
            next.push({ s: c, rank: scoreFor(a, mover, mover, 0.98) });
          }
        }
      }

      best[d] = levelBest;
      if (levelBest >= WIN || d === D) {
        for (let r = d + 1; r <= D; r++) best[r] = levelBest;
        break;
      }
      if (next.length === 0) {
        for (let r = d + 1; r <= D; r++) best[r] = carry > -Infinity ? carry : levelBest;
        break;
      }
      next.sort((a, b) => b.rank - a.rank);
      beam = next.slice(0, this.profile.replyBeam).map(n => n.s);
    }
    return best;
  }

  /** Secuencias candidatas del turno propio (finales de turno). */
  private ownTurnCandidates(s0: EngineState, k: number): Candidate[] {
    const me = s0.stm;
    const w = this.w;
    const finals: Candidate[] = [];
    let beam: Candidate[] = [{ s: s0, moves: [], rank: 0 }];

    for (let d = 1; d <= k; d++) {
      const remaining = k - d;
      const children = new Map<string, Candidate>();

      for (const node of beam) {
        const legal = genLegal(node.s, node.s.stm, false, remaining + 1);
        if (legal.length === 0) {
          if (node.moves.length > 0) finals.push(node);
          continue;
        }
        for (let i = 0; i < legal.length; i++) {
          const c = makeMove(node.s, legal[i]);
          const moves = [...node.moves, legal[i]];
          if (c.result !== 0) {
            finals.push({ s: c, moves, rank: terminalScore(c, me) });
            continue;
          }
          if (c.rescueBy !== 0) {
            finals.push({ s: c, moves, rank: scoreFor(analyze(c, w), me, me) + w.tempo });
            continue;
          }
          const key = positionKey(c);
          if (children.has(key)) continue;
          const a = analyze(c, w);
          const rank = remaining > 0 ? scoreFor(a, me, me, 0.98) : scoreFor(a, me, -me as Side);
          children.set(key, { s: c, moves, rank });
        }
      }

      const sorted = [...children.values()].sort((a, b) => b.rank - a.rank);
      if (d === k) {
        finals.push(...sorted);
      } else {
        beam = sorted.slice(0, this.profile.ownBeam);
        if (beam.length === 0) break;
      }
    }
    return finals;
  }

  /** Nivel fácil: jugada a jugada, sin pensar en la respuesta del rival. */
  private greedyTurn(s0: EngineState, k: number): number[] {
    const me = s0.stm;
    const moves: number[] = [];
    let s = s0;
    for (let d = 1; d <= k; d++) {
      const legal = genLegal(s, s.stm, false, k - d + 1);
      if (legal.length === 0) break;
      let chosen: number;
      if (this.rng() < this.profile.randomMoveProb) {
        chosen = legal[Math.floor(this.rng() * legal.length)];
      } else {
        const remaining = k - d;
        const scored = legal.map(m => {
          const c = makeMove(s, m);
          let v: number;
          if (c.result !== 0) v = terminalScore(c, me);
          else if (c.rescueBy !== 0) v = scoreFor(analyze(c, this.w), me, me) + this.w.tempo;
          else {
            const a = analyze(c, this.w);
            // El nivel fácil solo ve sus propias capturas, no los peligros.
            v = remaining > 0 ? scoreFor(a, me, me, 0.98) : a.base * me;
          }
          return { m, v };
        });
        chosen = this.softmax(scored.map(x => ({ item: x.m, v: x.v }))) ?? legal[0];
      }
      moves.push(chosen);
      s = makeMove(s, chosen);
      if (s.result !== 0 || s.rescueBy !== 0) break;
    }
    return moves;
  }

  private pick(scored: { c: Candidate; v: number }[]): Candidate {
    const chosen = this.softmax(scored.map(x => ({ item: x.c, v: x.v })));
    return chosen ?? scored[0].c;
  }

  private softmax<T>(items: { item: T; v: number }[]): T | null {
    if (items.length === 0) return null;
    let bestV = -Infinity;
    for (const it of items) if (it.v > bestV) bestV = it.v;
    const T = this.profile.softmaxTemp;
    if (T <= 0) {
      // Empates: al azar, para no jugar siempre la misma partida.
      const top = items.filter(it => it.v >= bestV - 1e-6);
      return top[Math.floor(this.rng() * top.length)].item;
    }
    const weights = items.map(it => Math.exp(Math.max(-50, (it.v - bestV) / T)));
    const sum = weights.reduce((a, x) => a + x, 0);
    let r = this.rng() * sum;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r <= 0) return items[i].item;
    }
    return items[items.length - 1].item;
  }
}

export { WIN };
