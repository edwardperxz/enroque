/**
 * Evaluación de posiciones para ENROQUE.
 *
 * No es la evaluación de un motor de ajedrez clásico: aquí el rival puede
 * encadenar varias jugadas seguidas (cartas 1-5 y Wild), así que una pieza
 * colgada casi siempre se pierde, un jaque con jugadas de sobra es un rey
 * comido y el Wild guardado (escudo del rey) vale tanto como una pieza mayor.
 *
 * Todas las cifras están en centipeones y salen de `EvalWeights`, que se
 * ajustan con self-play (scripts/train-ai.ts).
 */

import {
  EngineState, Side, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
  KNIGHT_TARGETS, KING_TARGETS, RAYS,
} from './board';
import { TRAINED_WEIGHTS } from './weights';

export interface EvalWeights {
  pawn: number;
  knight: number;
  bishop: number;
  rook: number;
  queen: number;
  /** Wild guardado: escudo contra la captura del rey. */
  wild: number;
  /** Multiplicador de las tablas de casillas. */
  pst: number;
  /** Por casilla alcanzable por piezas menores y mayores. */
  mobility: number;
  /** Por cada ataque enemigo sobre la zona del rey (3×3). */
  kingZone: number;
  /** Multiplicador de kingZone si ese rey no tiene escudo. */
  kingZoneNoWild: number;
  /** Peón delante del rey. */
  shield: number;
  /** Quien mueve después puede comer: la mejor captura. */
  threatMax: number;
  /** ...y el resto de piezas colgadas (con varias jugadas caen varias). */
  threatRest: number;
  /** Bonus de peón pasado por fila avanzada. */
  passed: number;
  bishopPair: number;
  /** Fracción del valor de las 2 últimas piezas comidas (recuperables con +2). */
  restore: number;
  /** Valor de volver a jugar (tras un rescate el atacante repite turno). */
  tempo: number;
}

export const DEFAULT_WEIGHTS: EvalWeights = {
  pawn: 100,
  knight: 310,
  bishop: 330,
  rook: 500,
  queen: 950,
  wild: 400,
  pst: 1,
  mobility: 3,
  kingZone: 14,
  kingZoneNoWild: 1.6,
  shield: 12,
  threatMax: 0.6,
  threatRest: 0.3,
  passed: 12,
  bishopPair: 30,
  restore: 0.08,
  tempo: 150,
};

export const WEIGHTS: EvalWeights = { ...DEFAULT_WEIGHTS, ...TRAINED_WEIGHTS };

export const WIN = 100000;

// Tablas de casillas para las blancas, escritas con la fila 8 arriba.
const PST_SRC: Record<number, number[]> = {
  [PAWN]: [
     0,  0,  0,  0,  0,  0,  0,  0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
     5,  5, 10, 25, 25, 10,  5,  5,
     0,  0,  0, 20, 20,  0,  0,  0,
     5, -5,-10,  0,  0,-10, -5,  5,
     5, 10, 10,-20,-20, 10, 10,  5,
     0,  0,  0,  0,  0,  0,  0,  0,
  ],
  [KNIGHT]: [
    -50,-40,-30,-30,-30,-30,-40,-50,
    -40,-20,  0,  0,  0,  0,-20,-40,
    -30,  0, 10, 15, 15, 10,  0,-30,
    -30,  5, 15, 20, 20, 15,  5,-30,
    -30,  0, 15, 20, 20, 15,  0,-30,
    -30,  5, 10, 15, 15, 10,  5,-30,
    -40,-20,  0,  5,  5,  0,-20,-40,
    -50,-40,-30,-30,-30,-30,-40,-50,
  ],
  [BISHOP]: [
    -20,-10,-10,-10,-10,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5, 10, 10,  5,  0,-10,
    -10,  5,  5, 10, 10,  5,  5,-10,
    -10,  0, 10, 10, 10, 10,  0,-10,
    -10, 10, 10, 10, 10, 10, 10,-10,
    -10,  5,  0,  0,  0,  0,  5,-10,
    -20,-10,-10,-10,-10,-10,-10,-20,
  ],
  [ROOK]: [
     0,  0,  0,  0,  0,  0,  0,  0,
     5, 10, 10, 10, 10, 10, 10,  5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
    -5,  0,  0,  0,  0,  0,  0, -5,
     0,  0,  0,  5,  5,  0,  0,  0,
  ],
  [QUEEN]: [
    -20,-10,-10, -5, -5,-10,-10,-20,
    -10,  0,  0,  0,  0,  0,  0,-10,
    -10,  0,  5,  5,  5,  5,  0,-10,
     -5,  0,  5,  5,  5,  5,  0, -5,
      0,  0,  5,  5,  5,  5,  0, -5,
    -10,  5,  5,  5,  5,  5,  0,-10,
    -10,  0,  5,  0,  0,  0,  0,-10,
    -20,-10,-10, -5, -5,-10,-10,-20,
  ],
  [KING]: [
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -30,-40,-40,-50,-50,-40,-40,-30,
    -20,-30,-30,-40,-40,-30,-30,-20,
    -10,-20,-20,-20,-20,-20,-20,-10,
     20, 20,  0,  0,  0,  0, 20, 20,
     20, 30, 10,  0,  0, 10, 30, 20,
  ],
};
const KING_END_SRC = [
  -50,-40,-30,-20,-20,-30,-40,-50,
  -30,-20,-10,  0,  0,-10,-20,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 30, 40, 40, 30,-10,-30,
  -30,-10, 20, 30, 30, 20,-10,-30,
  -30,-30,  0,  0,  0,  0,-30,-30,
  -50,-30,-30,-30,-30,-30,-30,-50,
];

/** PST[type][sq] para blancas con a1 = 0. Las negras usan la casilla espejada. */
const PST: Float32Array[] = [];
const KING_END = new Float32Array(64);
{
  const toWhite = (src: number[]) => {
    const t = new Float32Array(64);
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) t[r * 8 + f] = src[(7 - r) * 8 + f];
    return t;
  };
  for (let type = 0; type <= KING; type++) PST.push(type === 0 ? new Float32Array(64) : toWhite(PST_SRC[type]));
  KING_END.set(toWhite(KING_END_SRC));
}
const mirror = (sq: number) => sq ^ 56;

export function pieceValues(w: EvalWeights): number[] {
  return [0, w.pawn, w.knight, w.bishop, w.rook, w.queen, 0];
}

/** Valor de capturar al rey: la partida, o el escudo del rival + repetir turno. */
export function kingCaptureValue(victimHasWild: boolean, w: EvalWeights): number {
  return victimHasWild ? w.wild + w.tempo : WIN;
}

export interface Analysis {
  /** Evaluación estática desde las blancas, sin contar quién mueve. */
  base: number;
  /** Lo que ganaría cada bando si moviera ahora (capturas disponibles). */
  threatW: number;
  threatB: number;
}

// Mapas de ataque reutilizables (la búsqueda es de un solo hilo).
const attW = new Uint8Array(64);
const attB = new Uint8Array(64);
const minAttW = new Int16Array(64);
const minAttB = new Int16Array(64);
const NO_ATTACKER = 32000;

/**
 * Analiza la posición: evaluación estática + amenazas inmediatas de cada bando.
 * La puntuación final depende de quién mueve después: usa `scoreFor`.
 */
export function analyze(s: EngineState, w: EvalWeights = WEIGHTS): Analysis {
  const b = s.b;
  const vals = pieceValues(w);
  attW.fill(0);
  attB.fill(0);
  minAttW.fill(NO_ATTACKER);
  minAttB.fill(NO_ATTACKER);

  let material = 0;
  let pst = 0;
  let mobility = 0;
  let nonPawnW = 0;
  let nonPawnB = 0;
  let bishopsW = 0;
  let bishopsB = 0;
  const pawnFilesW = new Uint8Array(8);
  const pawnFilesB = new Uint8Array(8);

  // Pasada 1: material y mapa de ataques.
  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (p === 0) continue;
    const side: Side = p > 0 ? 1 : -1;
    const type = p > 0 ? p : -p;
    const att = side === 1 ? attW : attB;
    const minAtt = side === 1 ? minAttW : minAttB;
    const v = type === KING ? 20000 : vals[type];

    if (type !== KING) {
      material += side * v;
      if (type !== PAWN) {
        if (side === 1) nonPawnW += v;
        else nonPawnB += v;
      }
    }
    if (type === BISHOP) {
      if (side === 1) bishopsW++;
      else bishopsB++;
    }
    if (type === PAWN) {
      if (side === 1) pawnFilesW[sq & 7]++;
      else pawnFilesB[sq & 7]++;
    }

    const mark = (t: number) => {
      att[t]++;
      if (v < minAtt[t]) minAtt[t] = v;
    };

    switch (type) {
      case PAWN: {
        const f = sq & 7;
        const r = (sq >> 3) + side;
        if (r >= 0 && r < 8) {
          if (f > 0) mark(r * 8 + f - 1);
          if (f < 7) mark(r * 8 + f + 1);
        }
        break;
      }
      case KNIGHT: {
        const kt = KNIGHT_TARGETS[sq];
        for (let i = 0; i < kt.length; i++) {
          mark(kt[i]);
          const t = b[kt[i]];
          if (t === 0 || (t > 0 ? 1 : -1) !== side) mobility += side;
        }
        break;
      }
      case KING: {
        const gt = KING_TARGETS[sq];
        for (let i = 0; i < gt.length; i++) mark(gt[i]);
        break;
      }
      default: {
        const d0 = type === BISHOP ? 4 : 0;
        const d1 = type === ROOK ? 4 : 8;
        const rays = RAYS[sq];
        for (let d = d0; d < d1; d++) {
          const ray = rays[d];
          for (let i = 0; i < ray.length; i++) {
            const t = ray[i];
            mark(t);
            const tp = b[t];
            if (tp === 0) {
              mobility += side;
              continue;
            }
            if ((tp > 0 ? 1 : -1) !== side) mobility += side;
            break;
          }
        }
      }
    }
  }

  const endgame = nonPawnW + nonPawnB <= 2 * (w.rook + w.bishop);

  // Pasada 2: casillas, peones pasados, amenazas.
  let passed = 0;
  let threatW = 0; // lo que ganarían las blancas moviendo ahora
  let threatB = 0;
  let restW = 0;
  let restB = 0;

  for (let sq = 0; sq < 64; sq++) {
    const p = b[sq];
    if (p === 0) continue;
    const side: Side = p > 0 ? 1 : -1;
    const type = p > 0 ? p : -p;
    const rel = side === 1 ? sq : mirror(sq);
    if (type === KING) {
      pst += side * (endgame ? KING_END[rel] : PST[KING][rel]);
      continue;
    }
    pst += side * PST[type][rel];

    if (type === PAWN) {
      const f = sq & 7;
      const r = sq >> 3;
      let isPassed = true;
      for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1) && isPassed; ff++) {
        for (let rr = r + side; rr >= 0 && rr < 8; rr += side) {
          if (b[rr * 8 + ff] === -side * PAWN) {
            isPassed = false;
            break;
          }
        }
      }
      if (isPassed) {
        const advance = side === 1 ? r - 1 : 6 - r;
        passed += side * advance * advance * (w.passed / 4);
      }
    }

    // ¿Puede comérsela el rival si le toca mover?
    const enemyAtt = side === 1 ? attB : attW;
    if (enemyAtt[sq] === 0) continue;
    const v = vals[type];
    const ownAtt = side === 1 ? attW : attB;
    const enemyMin = side === 1 ? minAttB[sq] : minAttW[sq];
    const gain = ownAtt[sq] === 0 ? v : Math.max(0, v - enemyMin);
    if (gain <= 0) continue;
    if (side === 1) {
      // amenaza de las negras
      if (gain > threatB) {
        restB += threatB;
        threatB = gain;
      } else restB += gain;
    } else {
      if (gain > threatW) {
        restW += threatW;
        threatW = gain;
      } else restW += gain;
    }
  }

  // Rey: zona atacada, escudo de peones y rey en jaque (capturable).
  let king = 0;
  for (const side of [1, -1] as Side[]) {
    const k = side === 1 ? s.kW : s.kB;
    if (k < 0) continue;
    const hasWild = side === 1 ? s.wildW : s.wildB;
    const enemyAtt = side === 1 ? attB : attW;
    let zone = 0;
    const gt = KING_TARGETS[k];
    for (let i = 0; i < gt.length; i++) zone += enemyAtt[gt[i]];
    zone += enemyAtt[k] * 2;
    const enemyMaterial = side === 1 ? nonPawnB : nonPawnW;
    const scale = Math.min(1, enemyMaterial / (w.queen + w.rook));
    king -= side * zone * w.kingZone * (hasWild ? 1 : w.kingZoneNoWild) * scale;

    if (!endgame) {
      const f = k & 7;
      const r = (k >> 3) + side;
      if (r >= 0 && r < 8) {
        for (let ff = Math.max(0, f - 1); ff <= Math.min(7, f + 1); ff++) {
          if (b[r * 8 + ff] === side * PAWN) king += side * w.shield;
        }
      }
    }

    if (enemyAtt[k] > 0) {
      const kv = kingCaptureValue(hasWild, w);
      if (side === 1) {
        if (kv > threatB) {
          restB += threatB;
          threatB = kv;
        }
      } else if (kv > threatW) {
        restW += threatW;
        threatW = kv;
      }
    }
  }

  let cards = 0;
  if (s.wildW) cards += w.wild;
  if (s.wildB) cards -= w.wild;
  // Piezas recuperables con un +2 (las dos últimas comidas).
  const lastTwo = (list: number[]) => {
    let sum = 0;
    for (let i = Math.max(0, list.length - 2); i < list.length; i++) sum += vals[list[i]];
    return sum;
  };
  cards += (lastTwo(s.capW) - lastTwo(s.capB)) * w.restore;

  const pair = (bishopsW >= 2 ? w.bishopPair : 0) - (bishopsB >= 2 ? w.bishopPair : 0);

  const base = material + pst * w.pst + mobility * w.mobility + passed + king + cards + pair;

  return {
    base,
    threatW: threatW >= WIN ? WIN : threatW * w.threatMax + restW * w.threatRest,
    threatB: threatB >= WIN ? WIN : threatB * w.threatMax + restB * w.threatRest,
  };
}

/**
 * Puntuación desde el punto de vista de `pov` sabiendo que el siguiente en
 * mover es `next` (sus capturas disponibles cuentan a su favor).
 */
export function scoreFor(a: Analysis, pov: Side, next: Side, kingThreatFactor = 0.8): number {
  let white = a.base;
  if (next === 1) white += a.threatW >= WIN ? WIN * kingThreatFactor : a.threatW;
  else white -= a.threatB >= WIN ? WIN * kingThreatFactor : a.threatB;
  return pov === 1 ? white : -white;
}

/** Valor de un estado terminal desde `pov`. */
export function terminalScore(s: EngineState, pov: Side): number {
  if (s.result === 2) return 0;
  return s.result === pov ? WIN : -WIN;
}
