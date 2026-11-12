import React, { useMemo } from 'react';
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BRAND_HEX } from '../sections';

const noRaycast = () => null;

/**
 * Contorno cartoon por "casco invertido": se dibuja la geometría con caras
 * traseras, desplazada a lo largo de normales suavizadas. Funciona con
 * cualquier geometría (extrusiones, torneados, cajas) y no depende de postproceso.
 */
export const Hull: React.FC<{ geometry: THREE.BufferGeometry; thickness?: number; color?: string }> = ({
  geometry, thickness = 0.06, color = BRAND_HEX.outline,
}) => {
  const hull = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', geometry.getAttribute('position').clone());
    if (geometry.index) g.setIndex(geometry.index.clone());
    const merged = mergeVertices(g, 1e-3);
    merged.computeVertexNormals();
    return merged;
  }, [geometry]);

  const material = useMemo(() => {
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uThickness = { value: thickness };
      shader.vertexShader = `uniform float uThickness;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\ntransformed += normalize(normal) * uThickness;',
      );
    };
    m.customProgramCacheKey = () => `hull-${thickness}`;
    return m;
  }, [color, thickness]);

  return <mesh geometry={hull} material={material} raycast={noRaycast} />;
};
