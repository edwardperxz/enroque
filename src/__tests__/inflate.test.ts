import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { chaikin, inflateOutline } from '../ui/pages/dashboard/three/inflate';
import { BODY_OUTLINE, toUnits } from '../ui/pages/dashboard/three/knightData';

/** Cuenta cuántos triángulos usan cada arista. */
const edgeUse = (g: THREE.BufferGeometry) => {
  const idx = g.index!.array;
  const count = new Map<string, number>();
  for (let i = 0; i < idx.length; i += 3) {
    const tri = [idx[i], idx[i + 1], idx[i + 2]];
    for (let k = 0; k < 3; k++) {
      const a = tri[k];
      const b = tri[(k + 1) % 3];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      count.set(key, (count.get(key) ?? 0) + 1);
    }
  }
  return [...count.values()];
};

describe('inflateOutline', () => {
  const circle = Array.from({ length: 64 }, (_, i) => {
    const a = (i / 64) * Math.PI * 2;
    return new THREE.Vector2(Math.cos(a), Math.sin(a));
  });

  it('genera una malla cerrada (ninguna arista con un solo triángulo)', () => {
    const { geometry } = inflateOutline(circle, { maxHalfDepth: 0.5, roundRadius: 0.4, spacing: 0.15 });
    expect(edgeUse(geometry).filter((n) => n === 1)).toHaveLength(0);
  });

  it('la altura es 0 en el borde y máxima en el interior', () => {
    const { heightAt } = inflateOutline(circle, { maxHalfDepth: 0.5, roundRadius: 0.4, spacing: 0.15 });
    expect(heightAt(0.999, 0)).toBeLessThan(0.08);
    expect(heightAt(0, 0)).toBeCloseTo(0.5, 2);
  });

  it('el caballo del logo produce una malla cerrada', () => {
    const outline = chaikin(BODY_OUTLINE.map(([x, y]) => new THREE.Vector2(...toUnits(x, y))), 2);
    const { geometry } = inflateOutline(outline, { maxHalfDepth: 0.62, roundRadius: 0.55, spacing: 0.11 });
    const uses = edgeUse(geometry);
    expect(uses.filter((n) => n === 1)).toHaveLength(0);
    expect(geometry.getAttribute('position').count).toBeGreaterThan(2000);
  });
});
