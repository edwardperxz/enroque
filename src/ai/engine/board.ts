/**
 * Tablero compacto para la búsqueda de la IA.
 *
 * Replica EXACTAMENTE las reglas de `MoveValidator` y los efectos de
 * `TurnManager.makeMove` (incluidas sus particularidades: el doble paso depende
 * de `hasMoved`, se puede comer al rey, en jaque vale cualquier jugada que deje
 * una salida al alcance de las jugadas del turno, el mate NO termina la
 * partida: con el rey acorralado se juega libremente y decide la carta...),
 * pero sin objetos ni Maps, para poder explorar miles de posiciones por turno.
 *
 * Casillas: sq = (rank - 1) * 8 + fileIndex  (a1 = 0, h8 = 63).
 * Piezas: signo = color (+ blancas, - negras), valor absoluto = tipo.
 */

import type { GameState, PlayerColor } from '../../core/game-state';
import type { PieceType } from '../../core/piece';
import type { Position } from '../../core/position';

export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

export type Side = 1 | -1;

export interface EngineState {
  b: Int8Array;
  /** hasMoved de la pieza que ocupa cada casilla. */
  moved: Uint8Array;
  /** La pieza de esa casilla es un peón coronado (el +2 la devuelve como peón). */
  promo: Uint8Array;
  /** Bando que mueve (= currentPlayer). */
  stm: Side;
  epTarget: number;
  epVictim: number;
  /** Color que hizo el doble paso (0 = no hay captura al paso). */
  epBy: 0 | Side;
  wildW: boolean;
  wildB: boolean;
  /** Tipos (ya "des-coronados") de las piezas comidas de cada color, en orden. */
  capW: number[];
  capB: number[];
  kW: number;
  kB: number;
  /** 0 en juego, 1/-1 gana ese color, 2 tablas. */
  result: 0 | 1 | -1 | 2;
  /**
   * Distinto de 0 si la última jugada comió a un rey con escudo: el rescate ya
   * está aplicado y el turno termina; vuelve a jugar el color indicado.
   */
  rescueBy: 0 | Side;
}

const TYPE_FROM_NAME: Record<PieceType, number> = {
  pawn: PAWN, knight: KNIGHT, bishop: BISHOP, rook: ROOK, queen: QUEEN, king: KING,
};
export const NAME_FROM_TYPE: PieceType[] = ['pawn', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king'];

export const sqFile = (sq: number) => sq & 7;
export const sqRank = (sq: number) => sq >> 3; // 0..7

export function posToSq(pos: { file: string; rank: number }): number {
  return (pos.rank - 1) * 8 + (pos.file.charCodeAt(0) - 97);
}

export function sqToPos(sq: number): Position {
  return {
    file: String.fromCharCode(97 + (sq & 7)) as Position['file'],
    rank: ((sq >> 3) + 1) as Position['rank'],
  };
}

export function sqName(sq: number): string {
  return String.fromCharCode(97 + (sq & 7)) + String((sq >> 3) + 1);
}

export const moveFrom = (m: number) => m & 63;
export const moveTo = (m: number) => m >> 6;
export const encodeMove = (from: number, to: number) => from | (to << 6);

export const sideOf = (color: PlayerColor): Side => (color === 'white' ? 1 : -1);
export const colorOf = (side: Side): PlayerColor => (side === 1 ? 'white' : 'black');

// ─── Tablas precalculadas ────────────────────────────────────────────────────

const KNIGHT_TARGETS: number[][] = [];
const KING_TARGETS: number[][] = [];
/** RAYS[sq][dir] = casillas en esa dirección; dirs 0-3 ortogonales, 4-7 diagonales. */
const RAYS: number[][][] = [];

{
  const kn = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  const kg = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (let sq = 0; sq < 64; sq++) {
    const f = sq & 7;
    const r = sq >> 3;
    KNIGHT_TARGETS.push(
      kn.filter(([df, dr]) => f + df >= 0 && f + df < 8 && r + dr >= 0 && r + dr < 8)
        .map(([df, dr]) => (r + dr) * 8 + f + df)
    );
    KING_TARGETS.push(
      kg.filter(([df, dr]) => f + df >= 0 && f + df < 8 && r + dr >= 0 && r + dr < 8)
        .map(([df, dr]) => (r + dr) * 8 + f + df)
    );
    const rays: number[][] = [];
    for (const [df, dr] of dirs) {
      const ray: number[] = [];
      let nf = f + df;
      let nr = r + dr;
      while (nf >= 0 && nf < 8 && nr >= 0 && nr < 8) {
        ray.push(nr * 8 + nf);
        nf += df;
        nr += dr;
      }
      rays.push(ray);
    }
    RAYS.push(rays);
  }
}

export { KNIGHT_TARGETS, KING_TARGETS, RAYS };

// ─── Conversión desde el estado real ─────────────────────────────────────────

export function fromGameState(gs: GameState): EngineState {
  const b = new Int8Array(64);
  const moved = new Uint8Array(64);
  const promo = new Uint8Array(64);
  let kW = -1;
  let kB = -1;

  for (const [, piece] of gs.board.pieces) {
    if (!piece.position) continue;
    const sq = posToSq(piece.position);
    const side = piece.color === 'white' ? 1 : -1;
    const type = TYPE_FROM_NAME[piece.type];
    b[sq] = side * type;
    moved[sq] = piece.hasMoved ? 1 : 0;
    promo[sq] = piece.originalType && piece.originalType !== piece.type ? 1 : 0;
    if (type === KING) {
      if (side === 1) kW = sq;
      else kB = sq;
    }
  }

  const restoreType = (p: { type: PieceType; originalType?: PieceType }) =>
    TYPE_FROM_NAME[p.originalType && p.originalType !== p.type ? p.originalType : p.type];

  const tracker = gs.captureTracker;
  const capW = tracker ? tracker.getCapturedPieces('white').map(restoreType) : [];
  const capB = tracker ? tracker.getCapturedPieces('black').map(restoreType) : [];

  const ep = gs.enPassant;

  return {
    b,
    moved,
    promo,
    stm: sideOf(gs.currentPlayer),
    epTarget: ep ? posToSq(ep.target) : -1,
    epVictim: ep ? posToSq(ep.victim) : -1,
    epBy: ep ? sideOf(ep.byColor) : 0,
    wildW: !!gs.players.get('white')?.savedWild,
    wildB: !!gs.players.get('black')?.savedWild,
    capW,
    capB,
    kW,
    kB,
    result: 0,
    rescueBy: 0,
  };
}

export function cloneState(s: EngineState): EngineState {
  return {
    b: s.b.slice(),
    moved: s.moved.slice(),
    promo: s.promo.slice(),
    stm: s.stm,
    epTarget: s.epTarget,
    epVictim: s.epVictim,
    epBy: s.epBy,
    wildW: s.wildW,
    wildB: s.wildB,
    capW: s.capW,
    capB: s.capB,
    kW: s.kW,
    kB: s.kB,
    result: s.result,
    rescueBy: s.rescueBy,
  };
}

// ─── Ataques ─────────────────────────────────────────────────────────────────

/** Réplica de MoveValidator.isSquareAttackedBy. */
export function isAttacked(b: Int8Array, sq: number, by: Side): boolean {
  const f = sq & 7;
  const r = sq >> 3;

  // Peones: un peón de `by` en la fila anterior (según su sentido) y columna adyacente.
  const pr = r - by;
  if (pr >= 0 && pr < 8) {
    const pawn = by * PAWN;
    if (f > 0 && b[pr * 8 + f - 1] === pawn) return true;
    if (f < 7 && b[pr * 8 + f + 1] === pawn) return true;
  }

  const knight = by * KNIGHT;
  const kt = KNIGHT_TARGETS[sq];
  for (let i = 0; i < kt.length; i++) if (b[kt[i]] === knight) return true;

  const king = by * KING;
  const gt = KING_TARGETS[sq];
  for (let i = 0; i < gt.length; i++) if (b[gt[i]] === king) return true;

  const rays = RAYS[sq];
  const rook = by * ROOK;
  const bishop = by * BISHOP;
  const queen = by * QUEEN;
  for (let d = 0; d < 8; d++) {
    const ray = rays[d];
    for (let i = 0; i < ray.length; i++) {
      const p = b[ray[i]];
      if (p === 0) continue;
      if (p === queen || p === (d < 4 ? rook : bishop)) return true;
      break;
    }
  }
  return false;
}

export function kingSq(s: EngineState, side: Side): number {
  return side === 1 ? s.kW : s.kB;
}

export function inCheck(s: EngineState, side: Side): boolean {
  const k = kingSq(s, side);
  return k >= 0 && isAttacked(s.b, k, -side as Side);
}

// ─── Generación de jugadas legales ───────────────────────────────────────────

/**
 * ¿La jugada (no de rey) deja al propio rey en jaque? Igual que
 * simulatesMoveLeavesKingInCheck: sin rey en el tablero, nunca.
 */
function leavesKingInCheck(s: EngineState, from: number, to: number, side: Side, epVictim: number): boolean {
  const k = kingSq(s, side);
  if (k < 0) return false;
  const b = s.b;
  const pFrom = b[from];
  const pTo = b[to];
  let pEp = 0;
  if (epVictim >= 0) {
    pEp = b[epVictim];
    b[epVictim] = 0;
  }
  b[to] = pFrom;
  b[from] = 0;
  const attacked = isAttacked(b, k, -side as Side);
  b[from] = pFrom;
  b[to] = pTo;
  if (epVictim >= 0) b[epVictim] = pEp;
  return attacked;
}

/**
 * Jugadas del plan de escape que se miran como máximo. Con más jugadas en la
 * carta no se prohíbe nada: si no hay salida en este horizonte, el rey cuenta
 * como acorralado y se juega libremente (así nunca se bloquea un plan largo).
 */
export const CHECK_ESCAPE_HORIZON = 3;

/**
 * Jugadas legales del bando `side` (por defecto el que mueve), igual que
 * TurnManager. `movesLeft` = jugadas que le quedan en el turno (contando esta);
 * solo importa estando en jaque (ver `genInCheck`).
 * Si `stopAtFirst`, devuelve en cuanto encuentra una (para el ahogado).
 */
export function genLegal(s: EngineState, side: Side = s.stm, stopAtFirst = false, movesLeft = 1): number[] {
  if (!inCheck(s, side)) return genMoves(s, side, stopAtFirst, false);
  return genInCheck(s, side, stopAtFirst, movesLeft);
}

/**
 * Jaque en ENROQUE: el rival no responde dentro del turno, así que lo que
 * importa es poder salir del jaque con las jugadas que quedan, no que cada
 * jugada lo resuelva por sí sola. Vale una jugada si:
 *  - saca al rey del jaque (o se come al rey rival), o
 *  - deja una salida al alcance con las jugadas restantes: acercar una pieza
 *    para comerse al atacante, quitar el escudo de un peón, apartar una pieza
 *    que tapa la huida del rey... (hasta CHECK_ESCAPE_HORIZON jugadas).
 * Si ninguna combinación lo salva (rey acorralado), se juega libremente: el
 * mate no termina la partida y, si el rey sigue en jaque, queda a tiro.
 */
function genInCheck(s: EngineState, side: Side, stopAtFirst: boolean, movesLeft: number): number[] {
  const depth = Math.max(1, Math.min(movesLeft, CHECK_ESCAPE_HORIZON));
  const all = genMoves(s, side, false, true);
  const out: number[] = [];
  for (let i = 0; i < all.length; i++) {
    const c = makeMove(s, all[i]);
    if (resolvesCheck(c, side) || (depth > 1 && canEscapeCheck(c, side, depth - 1))) {
      out.push(all[i]);
      if (stopAtFirst) return out;
    }
  }
  if (out.length > 0) return out;
  return stopAtFirst ? all.slice(0, 1) : all;
}

/** Tras una jugada de `side`: su rey ya no está en jaque o se ha comido al rey rival. */
function resolvesCheck(c: EngineState, side: Side): boolean {
  return c.result !== 0 || c.rescueBy !== 0 || !inCheck(c, side);
}

/**
 * ¿`side` (en jaque en `s`) puede salir del jaque en como mucho `d` jugadas?
 * Las jugadas intermedias pueden dejar al rey en jaque: el rival no responde.
 */
function canEscapeCheck(s: EngineState, side: Side, d: number): boolean {
  // Una sola jugada: cualquiera que lo deje a salvo, o comerse al rey rival.
  if (genMoves(s, side, true, false).length > 0) return true;
  const ek = kingSq(s, -side as Side);
  if (ek >= 0 && isAttacked(s.b, ek, side)) return true;
  if (d <= 1) return false;
  const all = genMoves(s, side, false, true);
  for (let i = 0; i < all.length; i++) {
    if (canEscapeCheck(makeMove(s, all[i]), side, d - 1)) return true;
  }
  return false;
}

/**
 * ¿Rey en "jaque sin salida"? En jaque y sin ninguna jugada que lo salve de una
 * vez (MoveValidator.isKingTrapped). Solo informa: decide la carta.
 */
export function isKingTrapped(s: EngineState, side: Side): boolean {
  return inCheck(s, side) && genMoves(s, side, true, false).length === 0;
}

/** Generador: con `relax`, las jugadas no exigen que el propio rey quede a salvo. */
function genMoves(s: EngineState, side: Side, stopAtFirst: boolean, relax: boolean): number[] {
  const out: number[] = [];
  const b = s.b;
  const enemy = -side as Side;

  for (let from = 0; from < 64; from++) {
    const p = b[from];
    if (p === 0 || (p > 0 ? 1 : -1) !== side) continue;
    const type = p > 0 ? p : -p;
    const f = from & 7;
    const r = from >> 3;

    switch (type) {
      case PAWN: {
        const nr = r + side;
        if (nr < 0 || nr > 7) break;
        const one = nr * 8 + f;
        if (b[one] === 0) {
          if ((relax || !leavesKingInCheck(s, from, one, side, -1))) {
            out.push(from | (one << 6));
            if (stopAtFirst) return out;
          }
          if (!s.moved[from]) {
            const tr = r + 2 * side;
            if (tr >= 0 && tr < 8) {
              const two = tr * 8 + f;
              if (b[two] === 0 && (relax || !leavesKingInCheck(s, from, two, side, -1))) {
                out.push(from | (two << 6));
                if (stopAtFirst) return out;
              }
            }
          }
        }
        for (let df = -1; df <= 1; df += 2) {
          const nf = f + df;
          if (nf < 0 || nf > 7) continue;
          const to = nr * 8 + nf;
          const t = b[to];
          if (t !== 0) {
            if ((t > 0 ? 1 : -1) === side) continue;
            if ((relax || !leavesKingInCheck(s, from, to, side, -1))) {
              out.push(from | (to << 6));
              if (stopAtFirst) return out;
            }
          } else if (s.epBy !== 0 && s.epBy !== side && s.epTarget === to) {
            if ((relax || !leavesKingInCheck(s, from, to, side, s.epVictim))) {
              out.push(from | (to << 6));
              if (stopAtFirst) return out;
            }
          }
        }
        break;
      }
      case KNIGHT: {
        const kt = KNIGHT_TARGETS[from];
        for (let i = 0; i < kt.length; i++) {
          const to = kt[i];
          const t = b[to];
          if (t !== 0 && (t > 0 ? 1 : -1) === side) continue;
          if ((relax || !leavesKingInCheck(s, from, to, side, -1))) {
            out.push(from | (to << 6));
            if (stopAtFirst) return out;
          }
        }
        break;
      }
      case BISHOP:
      case ROOK:
      case QUEEN: {
        const d0 = type === BISHOP ? 4 : 0;
        const d1 = type === ROOK ? 4 : 8;
        const rays = RAYS[from];
        for (let d = d0; d < d1; d++) {
          const ray = rays[d];
          for (let i = 0; i < ray.length; i++) {
            const to = ray[i];
            const t = b[to];
            if (t !== 0 && (t > 0 ? 1 : -1) === side) break;
            if ((relax || !leavesKingInCheck(s, from, to, side, -1))) {
              out.push(from | (to << 6));
              if (stopAtFirst) return out;
            }
            if (t !== 0) break;
          }
        }
        break;
      }
      case KING: {
        // Paso normal: el destino no puede quedar atacado. Se mira sin el rey en
        // su casilla, para que no se "esconda" en la misma línea de la torre o
        // el alfil que le da jaque (igual que validateKingMove).
        // Los reyes nunca se tocan (ni comiéndose): validateKingMove.
        const ek = kingSq(s, enemy);
        const gt = KING_TARGETS[from];
        for (let i = 0; i < gt.length; i++) {
          const to = gt[i];
          const t = b[to];
          if (t !== 0 && (t > 0 ? 1 : -1) === side) continue;
          if (ek >= 0 && Math.abs((to & 7) - (ek & 7)) <= 1 && Math.abs((to >> 3) - (ek >> 3)) <= 1) continue;
          let ok = relax;
          if (!ok) {
            b[from] = 0;
            ok = !isAttacked(b, to, enemy);
            b[from] = p;
          }
          if (ok) {
            out.push(from | (to << 6));
            if (stopAtFirst) return out;
          }
        }
        // Enroque.
        const home = side === 1 ? 0 : 7;
        if (!s.moved[from] && r === home && f === 4 && !isAttacked(b, from, enemy)) {
          const base = home * 8;
          // Corto
          if (b[base + 7] === side * ROOK && !s.moved[base + 7] &&
              b[base + 5] === 0 && b[base + 6] === 0 &&
              !isAttacked(b, base + 5, enemy) && !isAttacked(b, base + 6, enemy)) {
            out.push(from | ((base + 6) << 6));
            if (stopAtFirst) return out;
          }
          // Largo
          if (b[base] === side * ROOK && !s.moved[base] &&
              b[base + 1] === 0 && b[base + 2] === 0 && b[base + 3] === 0 &&
              !isAttacked(b, base + 2, enemy) && !isAttacked(b, base + 3, enemy)) {
            out.push(from | ((base + 2) << 6));
            if (stopAtFirst) return out;
          }
        }
        break;
      }
    }
  }
  return out;
}

export function hasLegalMove(s: EngineState, side: Side): boolean {
  return genLegal(s, side, true).length > 0;
}

// ─── Aplicar jugadas ─────────────────────────────────────────────────────────

/**
 * Aplica una jugada legal y devuelve un estado nuevo (no muta `s`).
 * El turno NO cambia: dentro de un turno el mismo bando encadena jugadas.
 */
export function makeMove(s: EngineState, m: number): EngineState {
  const from = m & 63;
  const to = m >> 6;
  const n = cloneState(s);
  const b = n.b;
  const p = b[from];
  const side: Side = p > 0 ? 1 : -1;
  const type = p > 0 ? p : -p;

  let captured = b[to];
  let capturedPromo = n.promo[to];
  const capturedMoved = n.moved[to];

  // Captura al paso
  if (type === PAWN && captured === 0 && s.epBy !== 0 && s.epBy !== side && to === s.epTarget) {
    captured = b[s.epVictim];
    capturedPromo = 0;
    b[s.epVictim] = 0;
    n.moved[s.epVictim] = 0;
    n.promo[s.epVictim] = 0;
  }

  b[to] = p;
  b[from] = 0;
  n.moved[to] = 1;
  n.moved[from] = 0;
  n.promo[to] = n.promo[from];
  n.promo[from] = 0;

  if (type === KING) {
    if (side === 1) n.kW = to;
    else n.kB = to;
    const df = (to & 7) - (from & 7);
    if (df === 2 || df === -2) {
      const base = from & ~7;
      const rookFrom = df === 2 ? base + 7 : base;
      const rookTo = df === 2 ? base + 5 : base + 3;
      b[rookTo] = b[rookFrom];
      b[rookFrom] = 0;
      n.moved[rookTo] = 1;
      n.moved[rookFrom] = 0;
    }
  }

  // Coronación (la partida contra la IA siempre corona a dama).
  if (type === PAWN && (to >> 3) === (side === 1 ? 7 : 0)) {
    b[to] = side * QUEEN;
    n.promo[to] = 1;
  }

  // Captura al paso: solo vive hasta que mueva el rival.
  if (n.epBy !== 0 && n.epBy !== side) {
    n.epBy = 0;
    n.epTarget = -1;
    n.epVictim = -1;
  }
  if (type === PAWN && Math.abs((to >> 3) - (from >> 3)) === 2) {
    n.epBy = side;
    n.epTarget = from + 8 * side;
    n.epVictim = to;
  }

  if (captured !== 0) {
    const victimSide: Side = captured > 0 ? 1 : -1;
    const victimType = captured > 0 ? captured : -captured;

    if (victimType === KING) {
      const hasWild = victimSide === 1 ? n.wildW : n.wildB;
      if (!hasWild) {
        n.result = side;
        return n;
      }
      // Rescate: el atacante desaparece y el rey vuelve a su casilla.
      const capturerRestore = n.promo[to] ? PAWN : (b[to] > 0 ? b[to] : -b[to]);
      b[to] = victimSide * KING;
      n.moved[to] = capturedMoved;
      n.promo[to] = 0;
      if (victimSide === 1) {
        n.wildW = false;
        n.kW = to;
      } else {
        n.wildB = false;
        n.kB = to;
      }
      if (side === 1) n.capW = [...n.capW, capturerRestore];
      else n.capB = [...n.capB, capturerRestore];
      // (Inalcanzable: los reyes no se tocan.) Si el atacante era un rey, desaparece.
      if (type === KING) {
        if (side === 1) n.kW = -1;
        else n.kB = -1;
      }
      n.epBy = 0;
      n.epTarget = -1;
      n.epVictim = -1;
      n.rescueBy = side;
      return n;
    }

    const restore = capturedPromo ? PAWN : victimType;
    if (victimSide === 1) n.capW = [...n.capW, restore];
    else n.capB = [...n.capB, restore];
  }

  // El mate ya no termina la partida: el rival juega con su carta y, si no
  // escapa, su rey queda a tiro (solo se gana capturando un rey sin Wild).

  return n;
}

/** Fin de turno: pasa el turno y comprueba el ahogado como TurnManager.endTurn. */
export function endTurn(s: EngineState): EngineState {
  const n = cloneState(s);
  n.stm = -s.stm as Side;
  n.rescueBy = 0;
  if (n.result === 0 && !inCheck(n, n.stm) && !hasLegalMove(n, n.stm)) {
    n.result = 2;
  }
  return n;
}

/** Hash rápido de la posición (para no repetir transposiciones en el haz). */
export function positionKey(s: EngineState): string {
  let key = '';
  const b = s.b;
  for (let i = 0; i < 64; i++) key += String.fromCharCode(b[i] + 80);
  return key + s.epTarget + (s.wildW ? 'W' : '') + (s.wildB ? 'B' : '');
}
