import * as THREE from 'three';
import { BRAND_HEX, CARD_HEX, type SectionColor, type SectionGlyph } from '../sections';

const W = 256;
const H = 384;
const cache = new Map<string, THREE.CanvasTexture>();

const roundRect = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
};

const drawGlyph = (ctx: CanvasRenderingContext2D, glyph: SectionGlyph, color: string, value?: number) => {
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const font = (size: number) => `${size}px 'Lilita One', 'Arial Black', sans-serif`;

  if (glyph === 'number' || glyph === 'draw-two') {
    const text = glyph === 'draw-two' ? '+2' : String(value ?? '');
    ctx.font = font(glyph === 'draw-two' ? 104 : 150);
    ctx.lineWidth = 10;
    ctx.strokeStyle = BRAND_HEX.outline;
    ctx.strokeText(text, 0, 8);
    ctx.fillText(text, 0, 8);
  } else if (glyph === 'reverse' || glyph === 'skip') {
    // Mismos trazos que CardGlyph (viewBox 50x50), escalados.
    ctx.scale(3.2, 3.2);
    ctx.translate(-25, -25);
    ctx.lineWidth = 5.5;
    ctx.lineCap = 'round';
    if (glyph === 'reverse') {
      ctx.stroke(new Path2D('M 12 25 A 13 13 0 0 1 34 15'));
      ctx.fill(new Path2D('M 32 8 L 37 16 L 28 18 Z'));
      ctx.stroke(new Path2D('M 38 25 A 13 13 0 0 1 16 35'));
      ctx.fill(new Path2D('M 18 42 L 13 34 L 22 32 Z'));
    } else {
      ctx.stroke(new Path2D('M 40 25 A 15 15 0 1 1 10 25 A 15 15 0 1 1 40 25'));
      ctx.stroke(new Path2D('M 14 14 L 36 36'));
    }
  } else if (glyph === 'wild') {
    const quad: [string, number][] = [
      [CARD_HEX.red, -Math.PI / 2], [CARD_HEX.blue, 0], [CARD_HEX.yellow, Math.PI / 2], [CARD_HEX.green, Math.PI],
    ];
    for (const [c, a] of quad) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, 62, a, a + Math.PI / 2);
      ctx.closePath();
      ctx.fillStyle = c;
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 62, 0, Math.PI * 2);
    ctx.lineWidth = 8;
    ctx.strokeStyle = BRAND_HEX.outline;
    ctx.stroke();
  }
  ctx.restore();
};

/**
 * Textura de carta estilo marca: color plano, borde crema, óvalo blanco inclinado
 * y símbolo central. `plain` = solo el óvalo (como las cartas de la crin del logo).
 */
export const getCardTexture = (color: SectionColor, glyph: SectionGlyph | 'plain', value?: number): THREE.CanvasTexture => {
  const key = `${color}-${glyph}-${value ?? ''}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const fill = CARD_HEX[color];

  // Contorno + borde crema + cara de color
  ctx.fillStyle = BRAND_HEX.outline;
  roundRect(ctx, 0, 0, W, H, 34);
  ctx.fill();
  ctx.fillStyle = BRAND_HEX.cream;
  roundRect(ctx, 10, 10, W - 20, H - 20, 26);
  ctx.fill();
  ctx.fillStyle = fill;
  roundRect(ctx, 26, 26, W - 52, H - 52, 18);
  ctx.fill();

  // Óvalo blanco inclinado
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-Math.PI / 6);
  ctx.beginPath();
  ctx.ellipse(0, 0, 78, 128, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  if (glyph !== 'plain') drawGlyph(ctx, glyph, color === 'wild' ? CARD_HEX.wild : fill, value);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache.set(key, tex);
  return tex;
};

/**
 * Carta de SECCIÓN (tablero 3D): el icono de la sección, grande, dentro del óvalo, para
 * que el usuario reconozca de un vistazo a dónde va cada casilla (el nombre aparece en la
 * etiqueta al pasar el cursor y en la leyenda: en la carta sería ilegible a ese tamaño).
 * `iconSvg` es el <svg> serializado del icono (Phosphor); se dibuja con un contorno
 * oscuro tipo cartoon cuando la imagen termina de cargar.
 */
export const getSectionCardTexture = (color: SectionColor, iconSvg: string, id: string): THREE.CanvasTexture => {
  const key = `section-${color}-${id}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const fill = CARD_HEX[color];
  const ink = color === 'yellow' ? '#C79A00' : fill; // el amarillo puro casi no contrasta sobre blanco

  // Base: contorno, borde crema, cara de color y óvalo blanco
  ctx.fillStyle = BRAND_HEX.outline;
  roundRect(ctx, 0, 0, W, H, 34);
  ctx.fill();
  ctx.fillStyle = BRAND_HEX.cream;
  roundRect(ctx, 10, 10, W - 20, H - 20, 26);
  ctx.fill();
  ctx.fillStyle = fill;
  roundRect(ctx, 26, 26, W - 52, H - 52, 18);
  ctx.fill();
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-Math.PI / 6);
  ctx.beginPath();
  ctx.ellipse(0, 0, 84, 132, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache.set(key, tex);

  // Icono: primero un contorno oscuro (varias copias desplazadas) y encima el color
  const toImage = (hex: string) => {
    const svg = iconSvg.replace(/fill="[^"]*"/, `fill="${hex}"`);
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    return img;
  };
  const outlineImg = toImage(BRAND_HEX.outline);
  const colorImg = toImage(ink);
  Promise.all([outlineImg.decode(), colorImg.decode()])
    .then(() => {
      const s = 168;
      const x = (W - s) / 2;
      const y = (H - s) / 2;
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 8) {
        ctx.drawImage(outlineImg, x + Math.cos(a) * 6, y + Math.sin(a) * 6, s, s);
      }
      ctx.drawImage(colorImg, x, y, s, s);
      tex.needsUpdate = true;
    })
    .catch(() => { /* si el SVG no carga, la carta queda con su nombre */ });
  return tex;
};

/**
 * Reverso de marca: azul noche, borde crema, óvalo tenue, patrón de rombos y el
 * caballo del logo en el centro (se dibuja cuando carga la imagen).
 */
let backTexture: THREE.CanvasTexture | null = null;
export const getCardBackTexture = (): THREE.CanvasTexture => {
  if (backTexture) return backTexture;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = BRAND_HEX.outline;
  roundRect(ctx, 0, 0, W, H, 34);
  ctx.fill();
  ctx.fillStyle = BRAND_HEX.cream;
  roundRect(ctx, 10, 10, W - 20, H - 20, 26);
  ctx.fill();
  ctx.fillStyle = BRAND_HEX.panel;
  roundRect(ctx, 26, 26, W - 52, H - 52, 18);
  ctx.fill();

  // Patrón de rombos sutil
  ctx.save();
  roundRect(ctx, 26, 26, W - 52, H - 52, 18);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let i = -H; i < W + H; i += 22) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + H, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i, H); ctx.lineTo(i + H, 0); ctx.stroke();
  }
  ctx.restore();

  // Óvalo amarillo de marca
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.rotate(-Math.PI / 6);
  ctx.beginPath();
  ctx.ellipse(0, 0, 80, 130, 0, 0, Math.PI * 2);
  ctx.fillStyle = CARD_HEX.yellow;
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = BRAND_HEX.outline;
  ctx.stroke();
  ctx.restore();

  backTexture = new THREE.CanvasTexture(canvas);
  backTexture.colorSpace = THREE.SRGBColorSpace;
  backTexture.anisotropy = 8;

  const img = new Image();
  img.onload = () => {
    const s = 190;
    ctx.drawImage(img, (W - s) / 2, (H - s) / 2 - 4, s, s);
    if (backTexture) backTexture.needsUpdate = true;
  };
  img.src = '/logo-principal.svg';
  return backTexture;
};

/** Gradiente de 4 tonos para MeshToonMaterial: cartoon, pero con transiciones más suaves. */
let toonGradient: THREE.DataTexture | null = null;
export const getToonGradient = (): THREE.DataTexture => {
  if (toonGradient) return toonGradient;
  const data = new Uint8Array([
    120, 120, 120, 255,
    178, 178, 178, 255,
    225, 225, 225, 255,
    255, 255, 255, 255,
  ]);
  toonGradient = new THREE.DataTexture(data, 4, 1, THREE.RGBAFormat);
  // Filtrado lineal: sombreado suave tipo vinilo (con Nearest, cualquier mínima variación
  // de la normal dibujaba bordes dentados entre bandas)
  toonGradient.minFilter = THREE.LinearFilter;
  toonGradient.magFilter = THREE.LinearFilter;
  toonGradient.needsUpdate = true;
  return toonGradient;
};
