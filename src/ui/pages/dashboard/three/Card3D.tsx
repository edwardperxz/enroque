import React, { useMemo } from 'react';
import * as THREE from 'three';
import { getCardGeometries, INVISIBLE } from './cardGeometry';
import { getCardBackTexture, getToonGradient } from './cardTexture';
import { Hull } from './Hull';
import { BRAND_HEX } from '../sections';

interface Card3DProps {
  width: number;
  height: number;
  depth?: number;
  front: THREE.Texture;
  /** Reverso; por defecto, el de marca. */
  back?: THREE.Texture;
  outline?: number;
}

/**
 * Carta 3D: esquinas redondeadas, canto crema y anverso/reverso independientes
 * (el texto del anverso nunca se ve en espejo por detrás).
 */
export const Card3D: React.FC<Card3DProps> = ({ width, height, depth = 0.05, front, back, outline = 0.035 }) => {
  const { face, edge } = getCardGeometries(width, height, depth);
  const backTex = back ?? getCardBackTexture();
  const edgeMaterials = useMemo(
    () => [INVISIBLE, new THREE.MeshToonMaterial({ color: BRAND_HEX.cream, gradientMap: getToonGradient() })],
    [],
  );
  const z = depth / 2 + 0.002;
  return (
    <group>
      <mesh geometry={edge} material={edgeMaterials} />
      <mesh geometry={face} position={[0, 0, z]}>
        <meshToonMaterial map={front} gradientMap={getToonGradient()} />
      </mesh>
      <mesh geometry={face} position={[0, 0, -z]} rotation={[0, Math.PI, 0]}>
        <meshToonMaterial map={backTex} gradientMap={getToonGradient()} />
      </mesh>
      {outline > 0 && <Hull geometry={edge} thickness={outline} />}
    </group>
  );
};
