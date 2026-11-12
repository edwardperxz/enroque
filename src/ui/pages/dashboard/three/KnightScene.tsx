import React, { useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Float } from '@react-three/drei';
import { KnightModel } from './KnightModel';
import { getCardTexture } from './cardTexture';
import { Card3D } from './Card3D';
import { soundManager } from '../../../../services/soundManager';
import type { SectionColor, SectionGlyph } from '../sections';

/** Cartas que orbitan alrededor del caballo. */
const ORBIT: { color: SectionColor; glyph: SectionGlyph; value?: number }[] = [
  { color: 'red', glyph: 'draw-two' },
  { color: 'blue', glyph: 'reverse' },
  { color: 'green', glyph: 'skip' },
  { color: 'wild', glyph: 'wild' },
  { color: 'yellow', glyph: 'number', value: 7 },
];

const OrbitCards: React.FC = () => {
  const ring = useRef<THREE.Group>(null);
  const textures = useMemo(() => ORBIT.map((c) => getCardTexture(c.color, c.glyph, c.value)), []);
  useFrame((_, delta) => {
    if (ring.current) ring.current.rotation.y += delta * 0.25;
  });
  return (
    <group ref={ring} position={[0, 3.2, 0]}>
      {/* Órbita a la altura del cuerpo: a la altura del pedestal las cartas
          delanteras salían por debajo del lienzo y quedaban cortadas. */}
      {textures.map((tex, i) => {
        const a = (i / ORBIT.length) * Math.PI * 2;
        return (
          <Float key={i} speed={2} rotationIntensity={0.5} floatIntensity={0.4}>
            <group position={[Math.cos(a) * 4, Math.sin(i * 1.7) * 0.45, Math.sin(a) * 4]} rotation={[0, -a + Math.PI / 2, 0.15]}>
              <Card3D width={0.95} height={1.38} depth={0.035} front={tex} outline={0.032} />
            </group>
          </Float>
        );
      })}
    </group>
  );
};

/** Ajusta escala y altura al tamaño del lienzo (móvil vs escritorio). */
const Fit: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { width, height } = useThree((s) => s.size);
  const compact = width < 520 || height < 400;
  const scale = compact ? 0.66 : 0.82;
  return <group position={[0, compact ? -2.9 : -3.1, 0]} scale={scale}>{children}</group>;
};

const KnightScene: React.FC = () => {
  const [hop, setHop] = useState(0);
  const [hover, setHover] = useState(false);

  return (
    <Canvas
      flat
      className={`dsh-canvas ${hover ? 'is-hover' : ''}`}
      dpr={[1, 2]}
      camera={{ position: [0, 1.2, 13], fov: 34 }}
      gl={{ antialias: true, alpha: true }}
      aria-hidden="true"
    >
      {/* Luz principal arriba-izquierda (como el sombreado del logo), relleno cálido y contraluz violeta */}
      <hemisphereLight args={['#fff6e8', '#30304A', 0.75]} />
      <directionalLight position={[-5, 8, 7]} intensity={1.65} />
      <directionalLight position={[6, 2, 4]} intensity={0.35} color="#FED906" />
      <directionalLight position={[4, 5, -6]} intensity={0.8} color="#845EF7" />
      <Fit>
        <KnightModel
          followPointer
          hopSignal={hop}
          onClick={() => { soundManager.play('move'); setHop((h) => h + 1); }}
          onPointerOver={() => setHover(true)}
          onPointerOut={() => setHover(false)}
        />
        <OrbitCards />
        <ContactShadows position={[0, -0.07, 0]} opacity={0.5} scale={11} blur={2.2} far={3} resolution={512} color="#1B1830" />
      </Fit>
    </Canvas>
  );
};

export default KnightScene;
