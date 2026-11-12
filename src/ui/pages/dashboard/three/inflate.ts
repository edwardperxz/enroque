import * as THREE from 'three';

type P = THREE.Vector2;

/** Suavizado de Chaikin para un polígono cerrado (cada iteración duplica los vértices). */
export const chaikin = (pts: P[], iterations = 2): P[] => {
  let out = pts;
  for (let it = 0; it < iterations; it++) {
    const next: P[] = [];
    for (let i = 0; i < out.length; i++) {
      const a = out[i];
      const b = out[(i + 1) % out.length];
      next.push(new THREE.Vector2(a.x * 0.75 + b.x * 0.25, a.y * 0.75 + b.y * 0.25));
      next.push(new THREE.Vector2(a.x * 0.25 + b.x * 0.75, a.y * 0.25 + b.y * 0.75));
    }
    out = next;
  }
  return out;
};

/**
 * Triangulación de Delaunay (Bowyer–Watson). Produce triángulos bien proporcionados;
 * earcut con puntos interiores generaba "puentes" larguísimos que rayaban la superficie.
 */
const delaunay = (pts: P[]): [number, number, number][] => {
  const n = pts.length;
  const box = new THREE.Box2().setFromPoints(pts);
  const size = Math.max(box.max.x - box.min.x, box.max.y - box.min.y) * 20;
  const cx = (box.min.x + box.max.x) / 2;
  const cy = (box.min.y + box.max.y) / 2;
  const all = [...pts, new THREE.Vector2(cx - size, cy - size), new THREE.Vector2(cx + size, cy - size), new THREE.Vector2(cx, cy + size)];

  interface Tri { a: number; b: number; c: number; x: number; y: number; r2: number }
  const circum = (a: number, b: number, c: number): Tri => {
    const A = all[a], B = all[b], C = all[c];
    const d = 2 * (A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y)) || 1e-12;
    const a2 = A.x * A.x + A.y * A.y, b2 = B.x * B.x + B.y * B.y, c2 = C.x * C.x + C.y * C.y;
    const x = (a2 * (B.y - C.y) + b2 * (C.y - A.y) + c2 * (A.y - B.y)) / d;
    const y = (a2 * (C.x - B.x) + b2 * (A.x - C.x) + c2 * (B.x - A.x)) / d;
    return { a, b, c, x, y, r2: (A.x - x) ** 2 + (A.y - y) ** 2 };
  };

  let tris: Tri[] = [circum(n, n + 1, n + 2)];
  for (let i = 0; i < n; i++) {
    const p = all[i];
    const bad: Tri[] = [];
    const keep: Tri[] = [];
    for (const t of tris) ((p.x - t.x) ** 2 + (p.y - t.y) ** 2 < t.r2 ? bad : keep).push(t);
    // Borde del hueco: aristas que pertenecen a un solo triángulo "malo"
    const edges = new Map<string, [number, number]>();
    for (const t of bad) {
      for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as [number, number][]) {
        const k = u < v ? `${u}_${v}` : `${v}_${u}`;
        if (edges.has(k)) edges.delete(k);
        else edges.set(k, [u, v]);
      }
    }
    for (const [u, v] of edges.values()) keep.push(circum(u, v, i));
    tris = keep;
  }
  return tris.filter((t) => t.a < n && t.b < n && t.c < n).map((t) => [t.a, t.b, t.c]);
};

const pointInPolygon = (p: P, poly: P[]): boolean => {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
};

const distToPolygon = (p: P, poly: P[]): number => {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j];
    const b = poly[i];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const len2 = abx * abx + aby * aby || 1e-9;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / len2));
    const dx = a.x + abx * t - p.x;
    const dy = a.y + aby * t - p.y;
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
};

export interface InflateOptions {
  /** Grosor máximo (mitad) en la zona interior. */
  maxHalfDepth: number;
  /** Radio del redondeo del borde: a esa distancia del contorno se alcanza el grosor máximo. */
  roundRadius: number;
  /** Separación de la rejilla interior. */
  spacing: number;
  /** Multiplicador opcional del grosor según la posición (p. ej. afinar el hocico). */
  taper?: (x: number, y: number) => number;
}

export interface Inflated {
  geometry: THREE.BufferGeometry;
  /** Altura de la superficie delantera (z > 0) en un punto interior. */
  heightAt: (x: number, y: number) => number;
}

/**
 * "Infla" una silueta 2D (como un muñeco de vinilo): cada punto interior sube según su
 * distancia al contorno con un perfil circular, así las zonas anchas quedan gruesas y
 * redondeadas, y las estrechas (orejas, hocico) finas, sin aristas. Cara delantera y
 * trasera comparten los vértices del contorno, de modo que la malla es cerrada.
 */
export const inflateOutline = (outline: P[], opts: InflateOptions): Inflated => {
  const { maxHalfDepth, roundRadius, spacing, taper } = opts;
  const profile = (d: number) => {
    const t = Math.min(1, d / roundRadius);
    return Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)));
  };
  const heightAt = (x: number, y: number) => {
    const p = new THREE.Vector2(x, y);
    return maxHalfDepth * profile(distToPolygon(p, outline)) * (taper ? taper(x, y) : 1);
  };

  // Contorno en sentido antihorario (cara delantera mirando a +z)
  const contour = THREE.ShapeUtils.isClockWise(outline) ? [...outline].reverse() : [...outline];

  // Puntos interiores (Steiner): rejilla + anillos cerca del borde para un redondeo fino
  const minGap = spacing * 0.45;
  const cell = new Map<string, P[]>();
  const key = (x: number, y: number) => `${Math.floor(x / minGap)},${Math.floor(y / minGap)}`;
  const tooClose = (p: P) => {
    const cx = Math.floor(p.x / minGap);
    const cy = Math.floor(p.y / minGap);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const q of cell.get(`${cx + dx},${cy + dy}`) ?? []) if (q.distanceToSquared(p) < minGap * minGap) return true;
      }
    }
    return false;
  };
  const steiner: P[] = [];
  const tryAdd = (p: P, minEdge: number) => {
    if (!pointInPolygon(p, contour)) return;
    if (distToPolygon(p, contour) < minEdge) return;
    if (tooClose(p)) return;
    steiner.push(p);
    const k = key(p.x, p.y);
    const arr = cell.get(k);
    if (arr) arr.push(p);
    else cell.set(k, [p]);
  };

  // Anillos interiores siguiendo el contorno (inward normals)
  const rings = [0.12, 0.3, 0.52, 0.78].map((f) => f * roundRadius);
  for (let i = 0; i < contour.length; i++) {
    const prev = contour[(i - 1 + contour.length) % contour.length];
    const next = contour[(i + 1) % contour.length];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    // contorno antihorario: el interior queda a la izquierda -> normal (-ty, tx)
    const nx = -ty / len;
    const ny = tx / len;
    for (const r of rings) tryAdd(new THREE.Vector2(contour[i].x + nx * r, contour[i].y + ny * r), r * 0.7);
  }
  // Rejilla interior en tresbolillo + desplazamiento pseudoaleatorio determinista:
  // una rejilla regular tiene cuatro puntos cocirculares por celda, caso degenerado de
  // Delaunay que deja agujeros/solapes (se veían motas del contorno a través del cuerpo).
  const box = new THREE.Box2().setFromPoints(contour);
  const hash = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s) - 0.5;
  };
  let row = 0;
  for (let y = box.min.y + spacing / 2; y < box.max.y; y += spacing * 0.866, row++) {
    const offset = row % 2 ? spacing / 2 : 0;
    let col = 0;
    for (let x = box.min.x + spacing / 2 + offset; x < box.max.x; x += spacing, col++) {
      const jx = hash(row, col) * spacing * 0.3;
      const jy = hash(col + 17, row + 31) * spacing * 0.3;
      tryAdd(new THREE.Vector2(x + jx, y + jy), roundRadius * 0.12);
    }
  }

  // Delaunay sobre contorno + puntos interiores; se descartan los triángulos fuera de la silueta
  const all = [...contour, ...steiner];
  const faces = delaunay(all).filter(([a, b, c]) => {
    const centroid = new THREE.Vector2((all[a].x + all[b].x + all[c].x) / 3, (all[a].y + all[b].y + all[c].y) / 3);
    return pointInPolygon(centroid, contour);
  });

  const N = contour.length;
  const M = steiner.length;
  const pos = new Float32Array((N + 2 * M) * 3);
  contour.forEach((p, i) => pos.set([p.x, p.y, 0], i * 3));
  steiner.forEach((p, j) => {
    const h = maxHalfDepth * profile(distToPolygon(p, contour)) * (taper ? taper(p.x, p.y) : 1);
    pos.set([p.x, p.y, h], (N + j) * 3);
    pos.set([p.x, p.y, -h], (N + M + j) * 3);
  });

  const front = (i: number) => i;
  const back = (i: number) => (i < N ? i : i + M);
  const index: number[] = [];
  // Orientación por triángulo: la cara delantera siempre mira a +z
  for (const [a, b, c] of faces) {
    const cross =
      (all[b].x - all[a].x) * (all[c].y - all[a].y) - (all[b].y - all[a].y) * (all[c].x - all[a].x);
    if (cross < 0) {
      index.push(front(a), front(c), front(b));
      index.push(back(a), back(b), back(c));
    } else {
      index.push(front(a), front(b), front(c));
      index.push(back(a), back(c), back(b));
    }
  }

  // Alisado laplaciano de las alturas (el borde queda fijo en z = 0): elimina el leve
  // "moteado" del sombreado que dejan las irregularidades de la triangulación.
  const neighbors: Set<number>[] = Array.from({ length: N + 2 * M }, () => new Set<number>());
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]];
    neighbors[a].add(b).add(c);
    neighbors[b].add(a).add(c);
    neighbors[c].add(a).add(b);
  }
  for (let pass = 0; pass < 6; pass++) {
    const z = new Float32Array(N + 2 * M);
    for (let v = N; v < N + 2 * M; v++) {
      let sum = 0;
      for (const nb of neighbors[v]) sum += pos[nb * 3 + 2];
      z[v] = pos[v * 3 + 2] * 0.5 + (sum / Math.max(1, neighbors[v].size)) * 0.5;
    }
    for (let v = N; v < N + 2 * M; v++) pos[v * 3 + 2] = z[v];
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return { geometry, heightAt };
};
