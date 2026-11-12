import * as THREE from 'three';

export interface CardGeometries {
  /** Cara (anverso o reverso) con UV 0..1 sobre todo el rectángulo. */
  face: THREE.ShapeGeometry;
  /** Canto: extrusión del rectángulo redondeado (las tapas no se dibujan). */
  edge: THREE.ExtrudeGeometry;
  depth: number;
}

const cache = new Map<string, CardGeometries>();

const roundedRect = (w: number, h: number, r: number) => {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
};

/** Geometrías compartidas de una carta con esquinas redondeadas. */
export const getCardGeometries = (w: number, h: number, depth = 0.05): CardGeometries => {
  const key = `${w}-${h}-${depth}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const r = Math.min(w, h) * 0.12;
  const shape = roundedRect(w, h, r);

  const face = new THREE.ShapeGeometry(shape, 6);
  const pos = face.getAttribute('position');
  const uv = face.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  }
  uv.needsUpdate = true;

  const edge = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 6 });
  edge.translate(0, 0, -depth / 2);

  const result = { face, edge, depth };
  cache.set(key, result);
  return result;
};

/** Material invisible para las tapas del canto (las caras se dibujan aparte). */
export const INVISIBLE = new THREE.MeshBasicMaterial({ visible: false });
