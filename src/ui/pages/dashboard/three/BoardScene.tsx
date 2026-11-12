import React, { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Html } from '@react-three/drei';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { Hull } from './Hull';
import { KnightModel } from './KnightModel';
import { Card3D } from './Card3D';
import { getCardTexture, getSectionCardTexture, getToonGradient } from './cardTexture';
import { BRAND_HEX, CARD_HEX, KNIGHT_HOME, type DashboardSection } from '../sections';

const toWorld = ([c, r]: [number, number]) => new THREE.Vector3(c - 3.5, 0, r - 3.5);
const SQUARE_TOP = 0.1;
const TRAVEL_TIME = 0.8;
/** Casilla con cantos redondeados (una sola geometría para las 64). */
const TILE_GEO = new RoundedBoxGeometry(0.96, 0.2, 0.96, 3, 0.045);
const FRAME_SIZE = 8.7;
const FRAME_GEO = new RoundedBoxGeometry(FRAME_SIZE, 0.3, FRAME_SIZE, 4, 0.12);

/** Coordenadas a–h / 1–8 pintadas sobre el marco (como en un tablero real). */
let coordsTexture: THREE.CanvasTexture | null = null;
const getCoordsTexture = () => {
  if (coordsTexture) return coordsTexture;
  const S = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = S;
  canvas.height = S;
  const ctx = canvas.getContext('2d')!;
  const toPx = (u: number) => ((u + FRAME_SIZE / 2) / FRAME_SIZE) * S;
  const margin = 4.175; // centro del margen entre las casillas (±4) y el borde (±4.35)
  ctx.font = "34px 'Lilita One', 'Arial Black', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(252, 237, 214, 0.78)';
  for (let i = 0; i < 8; i++) {
    const c = toPx(i - 3.5);
    const file = 'abcdefgh'[i];
    const rank = String(8 - i); // fila 0 = la más lejana = 8
    // Letras solo en el borde cercano: en el lejano la perspectiva las tapa y parecían motas
    ctx.fillText(file, c, toPx(margin));
    ctx.fillText(rank, toPx(-margin), c);
    ctx.fillText(rank, toPx(margin), c);
  }
  coordsTexture = new THREE.CanvasTexture(canvas);
  coordsTexture.colorSpace = THREE.SRGBColorSpace;
  coordsTexture.anisotropy = 8;
  return coordsTexture;
};
const KNIGHT_START_ROT: [number, number, number] = [0, -0.6, 0];
/** Posición inicial fija (array estable: R3F no la reaplica en cada render). */
const KNIGHT_START: [number, number, number] = [KNIGHT_HOME[0] - 3.5, SQUARE_TOP, KNIGHT_HOME[1] - 3.5];

interface BoardSceneProps {
  sections: DashboardSection[];
  labels: Record<string, string>;
  /** <svg> serializado del icono de cada sección (id -> svg): se pinta en su carta. */
  iconSvgs: Record<string, string>;
  activeIndex: number;
  /** Casilla (índice de sección) donde descansa el caballo; su carta se eleva para no solaparse. */
  occupiedIndex: number | null;
  /** Índice al que el caballo debe viajar (null = quieto). */
  travelIndex: number | null;
  onHover: (index: number) => void;
  onSelect: (index: number) => void;
  onArrive: (index: number) => void;
}

const CameraRig: React.FC = () => {
  const { camera, pointer } = useThree();
  useFrame((_, delta) => {
    const k = 1 - Math.exp(-delta * 3);
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, pointer.x * 1.2, k);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, 9.8 + pointer.y * 0.6, k);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, 9.6, k);
    camera.lookAt(0, -0.3, 0.4);
  });
  return null;
};

const Square: React.FC<{
  pos: THREE.Vector3; light: boolean; section?: DashboardSection; index: number; active: boolean; occupied: boolean;
  label?: string; iconSvg?: string; onHover: (i: number) => void; onSelect: (i: number) => void;
}> = ({ pos, light, section, index, active, occupied, label, iconSvg, onHover, onSelect }) => {
  const mat = useRef<THREE.MeshToonMaterial>(null);
  const card = useRef<THREE.Group>(null);
  const base = useMemo(() => new THREE.Color(light ? BRAND_HEX.boardLight : BRAND_HEX.boardDark), [light]);
  const glow = useMemo(() => new THREE.Color(section ? CARD_HEX[section.color] : BRAND_HEX.yellow), [section]);
  const idle = useMemo(() => (section ? base.clone().lerp(glow, 0.35) : base), [base, glow, section]);
  const highlight = useMemo(() => new THREE.Color(BRAND_HEX.yellow), []);
  // La carta muestra el ICONO de la sección (más fácil de reconocer que un número o símbolo)
  const tex = useMemo(() => {
    if (!section) return null;
    return iconSvg ? getSectionCardTexture(section.color, iconSvg, section.id) : getCardTexture(section.color, 'plain');
  }, [section, iconSvg]);

  useFrame(({ clock }, delta) => {
    const k = 1 - Math.exp(-delta * 8);
    if (mat.current) {
      mat.current.color.lerp(active ? highlight : idle, k);
    }
    if (card.current) {
      // Con el caballo encima, la carta flota por sobre su cabeza
      const lift = occupied ? 1.15 : active ? 0.35 : 0;
      card.current.position.y = THREE.MathUtils.lerp(card.current.position.y, 0.62 + lift + Math.sin(clock.elapsedTime * 2 + index) * 0.05, k);
      card.current.rotation.y = THREE.MathUtils.lerp(card.current.rotation.y, active ? Math.sin(clock.elapsedTime * 3) * 0.25 : 0, k);
    }
  });

  const interactive = section
    ? {
        onPointerOver: (e: { stopPropagation: () => void }) => { e.stopPropagation(); onHover(index); document.body.style.cursor = 'pointer'; },
        onPointerOut: () => { document.body.style.cursor = ''; },
        onClick: (e: { stopPropagation: () => void }) => { e.stopPropagation(); onSelect(index); },
      }
    : {};

  return (
    <group position={pos}>
      <mesh geometry={TILE_GEO} {...interactive}>
        <meshToonMaterial ref={mat} color={base} gradientMap={getToonGradient()} />
      </mesh>
      {section && tex && (
        <group ref={card} position={[0, 0.62, 0]} rotation={[-0.25, 0, 0]} {...interactive}>
          <Card3D width={0.66} height={0.98} depth={0.035} front={tex} outline={0.026} />
          {active && label && (
            <Html center position={[0, 0.82, 0]} zIndexRange={[20, 0]} pointerEvents="none">
              <span className={`dsh-board-label dsh-c-${section.color}`}>{label}</span>
            </Html>
          )}
        </group>
      )}
    </group>
  );
};

const TravellingKnight: React.FC<{ target: THREE.Vector3 | null; onArrive: () => void }> = ({ target, onArrive }) => {
  const g = useRef<THREE.Group>(null);
  const from = useRef(toWorld(KNIGHT_HOME));
  const to = useRef<THREE.Vector3 | null>(null);
  const start = useRef<number | null>(null);
  const arrived = useRef(onArrive);
  arrived.current = onArrive;

  useEffect(() => {
    if (!target || !g.current) return;
    from.current = g.current.position.clone().setY(0);
    to.current = target.clone();
    start.current = null;
    const dx = target.x - from.current.x;
    const dz = target.z - from.current.z;
    if (Math.abs(dx) + Math.abs(dz) > 0.01) g.current.rotation.y = Math.atan2(-dz, dx);
  }, [target]);

  useFrame(({ clock }) => {
    if (!g.current || !to.current) return;
    if (start.current === null) start.current = clock.elapsedTime;
    const k = Math.min(1, (clock.elapsedTime - start.current) / TRAVEL_TIME);
    const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    g.current.position.lerpVectors(from.current, to.current, e);
    g.current.position.y = SQUARE_TOP + Math.sin(Math.PI * k) * 2.2;
    if (k >= 1) {
      to.current = null;
      arrived.current();
    }
  });

  return (
    <group ref={g} position={KNIGHT_START} rotation={KNIGHT_START_ROT}>
      <group scale={0.17}>
        <KnightModel baseYaw={0} />
      </group>
    </group>
  );
};

const BoardScene: React.FC<BoardSceneProps> = ({ sections, labels, iconSvgs, activeIndex, occupiedIndex, travelIndex, onHover, onSelect, onArrive }) => {
  const squares = useMemo(() => {
    const out: { key: string; pos: THREE.Vector3; light: boolean; sectionIndex: number }[] = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sectionIndex = sections.findIndex((s) => s.square[0] === c && s.square[1] === r);
        out.push({ key: `${c}-${r}`, pos: toWorld([c, r]), light: (c + r) % 2 === 0, sectionIndex });
      }
    }
    return out;
  }, [sections]);

  const target = useMemo(
    () => (travelIndex !== null ? toWorld(sections[travelIndex].square).setY(SQUARE_TOP) : null),
    [travelIndex, sections],
  );

  useEffect(() => () => { document.body.style.cursor = ''; }, []);

  return (
    <Canvas flat className="dsh-canvas" dpr={[1, 2]} camera={{ position: [0, 9.8, 9.6], fov: 40 }} gl={{ antialias: true, alpha: true }}>
      <CameraRig />
      <hemisphereLight args={['#fff6e8', '#30304A', 0.8]} />
      <directionalLight position={[-4, 10, 7]} intensity={1.5} />
      <directionalLight position={[6, 4, -6]} intensity={0.6} color="#845EF7" />

      {/* Marco del tablero con coordenadas */}
      <group position={[0, -0.22, 0]}>
        <mesh geometry={FRAME_GEO}>
          <meshToonMaterial color={BRAND_HEX.panel} gradientMap={getToonGradient()} />
        </mesh>
        <Hull geometry={FRAME_GEO} thickness={0.06} />
        <mesh position={[0, 0.152, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[FRAME_SIZE, FRAME_SIZE]} />
          <meshBasicMaterial map={getCoordsTexture()} transparent depthWrite={false} />
        </mesh>
      </group>

      {squares.map((sq) => (
        <Square
          key={sq.key}
          pos={sq.pos}
          light={sq.light}
          index={sq.sectionIndex}
          section={sq.sectionIndex >= 0 ? sections[sq.sectionIndex] : undefined}
          label={sq.sectionIndex >= 0 ? labels[sections[sq.sectionIndex].id] : undefined}
          iconSvg={sq.sectionIndex >= 0 ? iconSvgs[sections[sq.sectionIndex].id] : undefined}
          active={sq.sectionIndex >= 0 && sq.sectionIndex === activeIndex}
          occupied={sq.sectionIndex >= 0 && sq.sectionIndex === occupiedIndex}
          onHover={onHover}
          onSelect={onSelect}
        />
      ))}

      <TravellingKnight target={target} onArrive={() => travelIndex !== null && onArrive(travelIndex)} />
      <ContactShadows position={[0, -0.38, 0]} opacity={0.5} scale={12} blur={2.5} far={3} color="#1B1830" />
    </Canvas>
  );
};

export default BoardScene;
