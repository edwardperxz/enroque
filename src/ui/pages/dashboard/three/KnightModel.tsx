import React, { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { BRAND_HEX } from '../sections';
import { getCardTexture, getToonGradient } from './cardTexture';
import { Hull } from './Hull';
import { Card3D } from './Card3D';
import { chaikin, inflateOutline, type Inflated } from './inflate';
import { BACK_EAR_OUTLINE, BASE, BODY_OUTLINE, CHEEK_LINE, EYE, MANE_CARDS, toUnits } from './knightData';

/**
 * Caballo de ENROQUE en 3D, construido a partir de la silueta EXTRAÍDA del logo
 * (ver knightData.ts) e "inflado" como un muñeco de vinilo: cuello y cabeza
 * redondeados, orejas y hocico finos de forma natural, sin aristas.
 * Detalles: segunda oreja, ojo con brillo y parpadeo, línea de mejilla pegada a la
 * superficie, pedestal de dos escalones con las medidas del logo y crin de cartas
 * reales (esquinas redondeadas, canto y reverso de marca).
 */

const vec = ([x, y]: readonly [number, number]) => {
  const [u, v] = toUnits(x, y);
  return new THREE.Vector2(u, v);
};

// ---------- Geometrías (se construyen una sola vez y se comparten) ----------
interface KnightGeometries {
  body: Inflated;
  backEar: Inflated;
  base: THREE.LatheGeometry;
  cheek: THREE.TubeGeometry[];
  eyeZ: number;
}
let geometries: KnightGeometries | null = null;

const BODY_HALF_DEPTH = 0.62;
const EAR_OFFSET_Z = -0.3;

const buildGeometries = (): KnightGeometries => {
  // Cuerpo: silueta suavizada e inflada; el hocico se afina un poco
  const body = inflateOutline(chaikin(BODY_OUTLINE.map(vec), 2), {
    maxHalfDepth: BODY_HALF_DEPTH,
    roundRadius: 0.55,
    spacing: 0.11,
    taper: (x) => (x > 1.5 ? THREE.MathUtils.lerp(1, 0.78, THREE.MathUtils.smoothstep(x, 1.5, 2.45)) : 1),
  });

  // Oreja trasera: pieza fina
  const backEar = inflateOutline(chaikin(BACK_EAR_OUTLINE.map(vec), 2), {
    maxHalfDepth: 0.13,
    roundRadius: 0.16,
    spacing: 0.05,
  });

  // Pedestal torneado con cantos redondeados (medidas del logo)
  const cx = (BASE.centerX - 540) / 100;
  const u = (px: number) => px / 100;
  const y = (py: number) => (850 - py) / 100;
  const c = u(BASE.corner);
  const r1 = u(BASE.lower.halfWidth);
  const r2 = u(BASE.upper.halfWidth);
  const yb = y(BASE.lower.bottom);
  const ym = y(BASE.lower.top);
  const yt = y(BASE.upper.top);
  const pts: THREE.Vector2[] = [];
  const arc = (ccx: number, ccy: number, rad: number, a0: number, a1: number) => {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + ((a1 - a0) * i) / 6;
      pts.push(new THREE.Vector2(ccx + Math.cos(a) * rad, ccy + Math.sin(a) * rad));
    }
  };
  pts.push(new THREE.Vector2(0, yb));
  arc(r1 - c, yb + c, c, -Math.PI / 2, 0); // canto inferior
  arc(r1 - c, ym - c, c, 0, Math.PI / 2); // canto superior del escalón bajo
  pts.push(new THREE.Vector2(r2 + c * 0.5, ym));
  arc(r2 - c, ym + c, c, -Math.PI / 2, 0); // arranque del escalón alto
  arc(r2 - c, yt - c, c, 0, Math.PI / 2); // canto superior
  pts.push(new THREE.Vector2(0, yt));
  const base = new THREE.LatheGeometry(pts, 72);
  base.translate(cx, 0, 0);

  // Mejilla: el trazo del logo, apoyado sobre la superficie curva (ambos lados)
  const cheekCurve2d = new THREE.SplineCurve(CHEEK_LINE.map(vec));
  const cheek = [1, -1].map((side) => {
    const pts3 = cheekCurve2d
      .getSpacedPoints(36)
      .map((p) => new THREE.Vector3(p.x, p.y, side * (body.heightAt(p.x, p.y) + 0.018)));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts3), 64, 0.048, 10, false);
  });

  const [ex, ey] = toUnits(EYE.x, EYE.y);
  return { body, backEar, base, cheek, eyeZ: body.heightAt(ex, ey) };
};

const getGeometries = () => (geometries ??= buildGeometries());

// ---------- Crin de cartas ----------
const CARD_W = 1.12;
const CARD_H = 1.62;

const ManeCard: React.FC<{ x: number; y: number; rot: number; color: 'red' | 'yellow' | 'green' | 'blue'; index: number }> = ({ x, y, rot, color, index }) => {
  const ref = useRef<THREE.Group>(null);
  const tex = useMemo(() => getCardTexture(color, 'plain'), [color]);
  const base = THREE.MathUtils.degToRad(rot);
  const [ux, uy] = toUnits(x, y);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    // Ondulación suave y desfasada de la crin
    ref.current.rotation.z = base + Math.sin(clock.elapsedTime * 1.4 + index * 0.8) * 0.03;
  });
  // Abanico: cada carta un poco más atrás y girada, para que tengan profundidad entre sí
  return (
    <group ref={ref} position={[ux, uy, -0.02 - index * 0.035]} rotation={[0, (index - 2) * 0.07, base]}>
      <Card3D width={CARD_W} height={CARD_H} depth={0.045} front={tex} outline={0.045} />
    </group>
  );
};

// ---------- Ojos ----------
const Eyes: React.FC<{ eyeZ: number }> = ({ eyeZ }) => {
  const group = useRef<THREE.Group>(null);
  const nextBlink = useRef(2 + Math.random() * 2);
  const [ex, ey] = toUnits(EYE.x, EYE.y);
  const r = EYE.r / 100;
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    const t = clock.elapsedTime;
    // Parpadeo cada 3–5 s (0,14 s cerrado)
    let s = 1;
    if (t > nextBlink.current) {
      const k = (t - nextBlink.current) / 0.14;
      if (k >= 1) nextBlink.current = t + 3 + Math.random() * 2;
      else s = Math.max(0.08, Math.abs(Math.cos(k * Math.PI)));
    }
    g.children.forEach((eye) => { eye.scale.y = s; });
  });
  return (
    <group ref={group}>
      {[1, -1].map((side) => (
        <group key={side} position={[ex, ey, side * (eyeZ - 0.03)]}>
          <mesh scale={[1, 1.08, 0.42]}>
            <sphereGeometry args={[r, 28, 20]} />
            <meshBasicMaterial color={BRAND_HEX.outline} />
          </mesh>
          {/* Brillo: da vida a la mirada */}
          <mesh position={[r * 0.32, r * 0.36, side * r * 0.36]}>
            <sphereGeometry args={[r * 0.26, 14, 10]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        </group>
      ))}
    </group>
  );
};

export interface KnightModelProps {
  /** Seguir el puntero con la mirada (variante A). */
  followPointer?: boolean;
  /** Incrementar para disparar un salto. */
  hopSignal?: number;
  /** Orientación base en Y (radianes). */
  baseYaw?: number;
  /** Mostrar la crin de cartas. */
  withMane?: boolean;
  onClick?: () => void;
  onPointerOver?: () => void;
  onPointerOut?: () => void;
}

const HOP_TIME = 0.95;

export const KnightModel: React.FC<KnightModelProps> = ({
  followPointer = false, hopSignal = 0, withMane = true, baseYaw = -0.35, onClick, onPointerOver, onPointerOut,
}) => {
  const root = useRef<THREE.Group>(null);
  const hopGroup = useRef<THREE.Group>(null);
  const hopStart = useRef<number | null>(null);
  const lastHop = useRef(hopSignal);
  const gradient = getToonGradient();
  const geo = getGeometries();

  useFrame(({ clock, pointer }, delta) => {
    const g = root.current;
    const hop = hopGroup.current;
    if (!g || !hop) return;
    const t = clock.elapsedTime;

    if (hopSignal !== lastHop.current) {
      lastHop.current = hopSignal;
      hopStart.current = t;
    }

    // Salto con anticipación (se agacha), vuelo con giro y aterrizaje con aplastamiento
    let hopY = 0;
    let spin = 0;
    let squash = 0;
    if (hopStart.current !== null) {
      const k = (t - hopStart.current) / HOP_TIME;
      if (k >= 1) {
        hopStart.current = null;
      } else if (k < 0.15) {
        squash = Math.sin((k / 0.15) * Math.PI) * 0.6; // anticipación
      } else if (k < 0.82) {
        const f = (k - 0.15) / 0.67;
        hopY = Math.sin(Math.PI * f) * 1.7;
        spin = THREE.MathUtils.smootherstep(f, 0, 1) * Math.PI * 2;
        squash = -Math.sin(Math.PI * f) * 0.35; // se estira en el aire
      } else {
        squash = Math.sin(((k - 0.82) / 0.18) * Math.PI); // aterriza
      }
    }

    // Respiración sutil en reposo
    const breathe = hopStart.current === null ? Math.sin(t * 2.2) * 0.012 : 0;
    hop.position.y = hopY + Math.sin(t * 1.3) * 0.07;
    hop.rotation.y = spin;
    hop.scale.set(1 + squash * 0.07 - breathe * 0.5, 1 - squash * 0.11 + breathe, 1 + squash * 0.07 - breathe * 0.5);

    const damp = 1 - Math.exp(-delta * 5);
    const targetY = (followPointer ? pointer.x * 0.7 : 0) + baseYaw;
    const targetX = followPointer ? -pointer.y * 0.18 : 0;
    g.rotation.y = THREE.MathUtils.lerp(g.rotation.y, targetY, damp);
    g.rotation.x = THREE.MathUtils.lerp(g.rotation.x, targetX, damp);
  });

  return (
    <group
      ref={root}
      onClick={(e) => { e.stopPropagation(); onClick?.(); }}
      onPointerOver={(e) => { e.stopPropagation(); onPointerOver?.(); }}
      onPointerOut={() => onPointerOut?.()}
    >
      <group ref={hopGroup}>
        {/* Pedestal */}
        <mesh geometry={geo.base}>
          <meshToonMaterial color={BRAND_HEX.panel} gradientMap={gradient} />
        </mesh>
        <Hull geometry={geo.base} thickness={0.085} />

        {/* Cuerpo */}
        <mesh geometry={geo.body.geometry}>
          <meshToonMaterial color={BRAND_HEX.cream} gradientMap={gradient} />
        </mesh>
        <Hull geometry={geo.body.geometry} thickness={0.11} />

        {/* Oreja trasera */}
        <group position={[0, 0, EAR_OFFSET_Z]}>
          <mesh geometry={geo.backEar.geometry}>
            <meshToonMaterial color={BRAND_HEX.creamDark} gradientMap={gradient} />
          </mesh>
          <Hull geometry={geo.backEar.geometry} thickness={0.075} />
        </group>

        {/* Mejillas */}
        {geo.cheek.map((g, i) => (
          <mesh key={i} geometry={g}>
            <meshBasicMaterial color={BRAND_HEX.outline} />
          </mesh>
        ))}

        <Eyes eyeZ={geo.eyeZ} />

        {/* Crin de cartas */}
        {withMane && MANE_CARDS.map((c, i) => <ManeCard key={i} index={i} {...c} />)}
      </group>
    </group>
  );
};
