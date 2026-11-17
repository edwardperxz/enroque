/**
 * Incursiones contra el rey.
 *
 * Lo que distingue a ENROQUE: durante un turno el rival NO responde, así que
 * una sola pieza con varias jugadas puede caminar hasta el rey y comérselo
 * (p. ej. Td8, Txd2, Txe2+, Txe1 con una carta de 4). La búsqueda en haz puede
 * descartar la primera jugada "tranquila" de esa ruta; esto la calcula exacta.
 *
 * Búsqueda en anchura por pieza sobre el tablero fijo: la pieza puede comer por
 * el camino (se detiene en la casilla comida) y las propias bloquean. Las rutas
 * se verifican después con las reglas reales (genLegal/makeMove).
 */

import {
  EngineState, Side, PAWN, KNIGHT, KING, BISHOP, ROOK,
  KNIGHT_TARGETS, RAYS, genLegal, makeMove,
} from './board';

export interface Raid {
  moves: number[];
  /** Estado tras la incursión (partida ganada o rey rescatado). */
  end: EngineState;
}

function pieceTargets(b: Int8Array, type: number, side: Side, from: number, out: number[]): void {
  out.length = 0;
  switch (type) {
    case PAWN: {
      const f = from & 7;
      const r = (from >> 3) + side;
      if (r < 0 || r > 7) return;
      if (b[r * 8 + f] === 0) out.push(r * 8 + f);
      for (const df of [-1, 1]) {
        const nf = f + df;
        if (nf < 0 || nf > 7) continue;
        const t = b[r * 8 + nf];
        if (t !== 0 && (t > 0 ? 1 : -1) !== side) out.push(r * 8 + nf);
      }
      return;
    }
    case KNIGHT: {
      for (const t of KNIGHT_TARGETS[from]) {
        const p = b[t];
        if (p === 0 || (p > 0 ? 1 : -1) !== side) out.push(t);
      }
      return;
    }
    default: {
      const d0 = type === BISHOP ? 4 : 0;
      const d1 = type === ROOK ? 4 : 8;
      const rays = RAYS[from];
      for (let d = d0; d < d1; d++) {
        for (const t of rays[d]) {
          const p = b[t];
          if (p !== 0 && (p > 0 ? 1 : -1) === side) break;
          out.push(t);
          if (p !== 0) break;
        }
      }
    }
  }
}

/**
 * Ruta más corta (≤ maxMoves) de una pieza de `attacker` hasta comerse al rey
 * rival, verificada con las reglas reales. null si no hay.
 */
export function findKingRaid(s: EngineState, attacker: Side, maxMoves: number): Raid | null {
  const victim = -attacker as Side;
  const target = victim === 1 ? s.kW : s.kB;
  if (target < 0 || maxMoves <= 0) return null;

  const b = s.b.slice();
  const dist = new Int8Array(64);
  const parent = new Int8Array(64);
  const targets: number[] = [];
  let best: number[] | null = null;

  for (let origin = 0; origin < 64; origin++) {
    const p = s.b[origin];
    if (p === 0 || (p > 0 ? 1 : -1) !== attacker) continue;
    const type = p > 0 ? p : -p;
    if (type === KING) continue;

    // La pieza "flota": su casilla de origen queda libre durante la ruta.
    b[origin] = 0;
    dist.fill(-1);
    parent.fill(-1);
    dist[origin] = 0;
    const queue = [origin];
    let found = -1;
    const limit = best ? Math.min(maxMoves, best.length - 1) : maxMoves;

    for (let qi = 0; qi < queue.length && found < 0; qi++) {
      const sq = queue[qi];
      if (dist[sq] >= limit) continue;
      // Si por el camino comió algo, en esa casilla ya no hay pieza rival
      // salvo la propia (que está aquí); los peones siguen siendo peones.
      pieceTargets(b, type, attacker, sq, targets);
      for (const t of targets) {
        if (dist[t] >= 0) continue;
        dist[t] = dist[sq] + 1;
        parent[t] = sq;
        if (t === target) {
          found = t;
          break;
        }
        // Una casilla con pieza rival se come y la ruta se detiene ahí.
        queue.push(t);
      }
    }
    b[origin] = p;

    if (found >= 0) {
      const path: number[] = [];
      for (let sq = found; sq !== origin; sq = parent[sq]) path.push(sq);
      path.push(origin);
      path.reverse();
      if (!best || path.length < best.length) best = path;
    }
  }

  if (!best) return null;

  // Verificar con las reglas reales (clavadas, jaques...).
  let st = s;
  const moves: number[] = [];
  for (let i = 0; i + 1 < best.length; i++) {
    const m = best[i] | (best[i + 1] << 6);
    if (!genLegal(st, attacker, false, maxMoves - i).includes(m)) return null;
    st = makeMove(st, m);
    moves.push(m);
    // Mate por el camino: también es el final de la incursión.
    if (st.result !== 0 || st.rescueBy !== 0) break;
  }
  if (st.result === 0 && st.rescueBy === 0) return null;
  return { moves, end: st };
}
