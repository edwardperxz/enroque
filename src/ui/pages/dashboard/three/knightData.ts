/**
 * Geometría del caballo EXTRAÍDA del logo oficial (public/logo-1024.png).
 *
 * Proceso (una sola vez, en el navegador): relleno por inundación de los píxeles
 * crema del cuerpo, cierre morfológico (r = 9 px) para tapar el ojo y la mejilla,
 * trazado del borde (Moore) y simplificación Ramer–Douglas–Peucker (ε = 1.3 px).
 * Coordenadas en píxeles del logo de 1024 px (y hacia abajo).
 */

/** Silueta del cuerpo (cabeza + cuello + oreja delantera). */
export const BODY_OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [595, 170], [603, 172], [607, 192], [606, 207], [603, 212], [603, 220], [599, 233], [600, 239],
  [605, 244], [617, 244], [630, 251], [639, 253], [649, 263], [654, 264], [667, 280], [675, 288],
  [678, 288], [680, 293], [693, 304], [694, 308], [708, 321], [708, 324], [718, 332], [723, 340],
  [738, 353], [781, 400], [789, 426], [787, 444], [779, 461], [767, 475], [757, 483], [735, 492],
  [716, 493], [703, 490], [695, 484], [690, 474], [678, 462], [666, 456], [654, 453], [628, 451],
  [607, 456], [591, 455], [587, 456], [582, 461], [581, 465], [585, 483], [597, 508], [610, 525],
  [650, 565], [666, 586], [676, 604], [684, 630], [686, 644], [685, 670], [681, 689], [674, 707],
  [663, 727], [640, 727], [405, 727], [400, 725], [401, 709], [406, 698], [406, 673], [402, 663],
  [403, 653], [400, 629], [396, 617], [396, 604], [388, 555], [389, 540], [385, 533], [385, 491],
  [389, 481], [387, 461], [391, 445], [391, 429], [394, 426], [400, 393], [405, 385], [409, 368],
  [414, 361], [416, 352], [422, 346], [425, 336], [456, 297], [483, 272], [488, 271], [496, 263],
  [501, 262], [507, 256], [520, 251], [525, 253], [529, 252], [535, 246], [536, 240], [541, 234],
  [542, 225], [550, 215], [552, 208], [576, 183], [585, 179],
];

/**
 * Oreja trasera (pieza aparte en el logo). Su base se prolonga hacia dentro de la
 * cabeza (dos últimos puntos inferiores) para que no quede hueco al girar el modelo.
 */
export const BACK_EAR_OUTLINE: ReadonlyArray<readonly [number, number]> = [
  [652, 189], [655, 189], [656, 199], [653, 218], [649, 230], [644, 239],
  [640, 262], [614, 252], [615, 228], [618, 216], [635, 199],
];

/** Ojo: centro y radio (px). */
export const EYE = { x: 628, y: 350, r: 20 } as const;

/** Trazo de la mejilla (línea negra interior del logo), de arriba a la mandíbula. */
export const CHEEK_LINE: ReadonlyArray<readonly [number, number]> = [
  [521, 364], [518, 380], [521, 395], [527, 410], [535, 426], [545, 439], [558, 449], [572, 455], [586, 458],
];

/** Pedestal de dos escalones (medido sobre el logo, px). */
export const BASE = {
  centerX: 528,
  upper: { halfWidth: 172, top: 726, bottom: 781 },
  lower: { halfWidth: 201, top: 781, bottom: 856 },
  corner: 13,
} as const;

/** Cartas de la crin: centro (px), inclinación (grados) y color. */
export const MANE_CARDS: ReadonlyArray<{ x: number; y: number; rot: number; color: 'red' | 'yellow' | 'green' | 'blue' }> = [
  { x: 484, y: 220, rot: 14, color: 'red' },
  { x: 378, y: 282, rot: 33, color: 'yellow' },
  { x: 314, y: 408, rot: 58, color: 'green' },
  { x: 306, y: 522, rot: 72, color: 'blue' },
  { x: 332, y: 628, rot: 84, color: 'red' },
];

/** Conversión px del logo -> unidades 3D (100 px = 1 u; origen a la altura y = 850 px). */
export const PX_ORIGIN = { x: 540, y: 850 } as const;
export const toUnits = (x: number, y: number): [number, number] => [(x - PX_ORIGIN.x) / 100, (PX_ORIGIN.y - y) / 100];
