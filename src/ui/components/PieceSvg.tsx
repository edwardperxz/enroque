import React, { useId } from 'react';
import { Piece, PieceType } from '../../core/piece';

interface PieceSvgProps {
  piece: Piece;
  className?: string;
  /** Sombra de apoyo bajo la pieza (solo en el tablero). */
  grounded?: boolean;
}

/**
 * Piezas 2D "Cartoon Bold".
 * Siluetas Staunton (dominio público, Wikimedia · viewBox 45×45) con:
 *  - cuerpo relleno con degradado (luz arriba, sombra abajo),
 *  - contorno grueso del color de outline de la marca,
 *  - detalles interiores en color de contraste (crema sobre las oscuras),
 *    para que se lean igual de bien en casillas claras y oscuras.
 */
interface PieceArt {
  /** Formas cerradas que llevan relleno. */
  body: string[];
  /** Trazos sin relleno que forman parte de la silueta (cruz del rey…). */
  strokes?: string[];
  /** Líneas interiores de detalle: van en color de contraste. */
  details?: string[];
  /** Puntos de detalle rellenos (ojo del caballo…). */
  dots?: string[];
  /** Brillo lateral: refuerza el volumen. */
  shine?: string;
}

const PIECE_ART: Record<PieceType, PieceArt> = {
  king: {
    strokes: ['M22.5 11.63V6M20 8h5'],
    body: [
      'M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5',
      'M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-2.5-7.5-12-10.5-16-4-3 6 5 10 5 10V37z',
    ],
    details: ['M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0'],
    shine: 'M9.5 21.5c.5-3 3.5-4.5 6.5-3',
  },
  queen: {
    body: [
      'M9 26c8.5-1.5 21-1.5 27 0l2.5-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-14V25L7 14l2 12z',
      'M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z',
      'M8.75 12a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 1 1 5.5 0z',
      'M16.75 9a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 1 1 5.5 0z',
      'M25.25 8a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 1 1 5.5 0z',
      'M33.75 9a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 1 1 5.5 0z',
      'M41.75 12a2.75 2.75 0 1 1-5.5 0 2.75 2.75 0 1 1 5.5 0z',
    ],
    details: ['M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0'],
  },
  rook: {
    body: [
      'M9 39h27v-3H9v3z',
      'M12.5 32l1.5-2.5h17l1.5 2.5h-20z',
      'M12 36v-4h21v4H12z',
      'M14 29.5v-13h17v13H14z',
      'M14 16.5L11 14h23l-3 2.5H14z',
      'M11 14V9h4v2h5V9h5v2h5V9h4v5H11z',
    ],
    details: ['M14 29.5h17M14 16.5h17M11 14h23'],
    shine: 'M17 19.5v7.5',
  },
  bishop: {
    body: [
      'M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.354.49-2.323.47-3-.5 1.354-1.94 3-2 3-2z',
      'M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z',
      'M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z',
    ],
    details: ['M17.5 26h10M15 30h15M22.5 15.5v5M20 18h5'],
    shine: 'M16.5 22.5c-.5-2.5.5-5 2.5-7',
  },
  knight: {
    body: [
      'M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21',
      'M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.042-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4.003 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-.994-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.992 2.5-3c1 0 1 3 1 3',
    ],
    dots: [
      'M9.5 25.5a.5.5 0 1 1-1 0 .5.5 0 1 1 1 0z',
      'M14.933 15.75a.5 1.5 30 1 1-.866-.5.5 1.5 30 1 1 .866.5z',
    ],
    details: ['M24.55 10.4c3.6 1 6.4 2.8 8.4 7.1 2 4.3 2.9 10.7 2.4 21'],
  },
  pawn: {
    body: [
      'M22.5 9c-2.21 0-4 1.79-4 4 0 .89.29 1.71.78 2.38C17.33 16.5 16 18.59 16 21c0 2.03.94 3.84 2.41 5.03C15.41 27.09 11 31.58 11 39.5H34c0-7.92-4.41-12.41-7.41-13.47C28.06 24.84 29 23.03 29 21c0-2.41-1.33-4.5-3.28-5.62.49-.67.78-1.49.78-2.38 0-2.21-1.79-4-4-4z',
    ],
    shine: 'M19.5 19.5c0-1.5.8-2.7 2-3.3',
  },
};

/** Tonos por ejército: luz → sombra del degradado, contraste de los detalles. */
const PALETTE = {
  white: { top: '#FFFBF2', bottom: '#E9CFA6', detail: 'var(--color-piece-outline, #1B1830)', shine: 'rgba(255,255,255,0.95)', rim: null },
  /* Las oscuras llevan un halo crema de marca por fuera del contorno (efecto
     pegatina): sin él se pierden sobre la casilla violeta. */
  black: { top: '#56567E', bottom: '#22213A', detail: 'var(--color-piece-white, #FCEDD6)', shine: 'rgba(255,255,255,0.28)', rim: 'var(--color-piece-white, #FCEDD6)' },
} as const;

export const PieceSvg: React.FC<PieceSvgProps> = ({ piece, className = '', grounded = false }) => {
  const rawId = useId();
  const gradId = `pg${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const art = PIECE_ART[piece.type] ?? PIECE_ART.pawn;
  const tone = piece.color === 'white' ? PALETTE.white : PALETTE.black;
  const outline = 'var(--color-piece-outline, #1B1830)';

  return (
    <svg
      viewBox="0 0 45 45"
      className={`piece-svg-img piece-${piece.color} piece-${piece.type} ${className}`}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={tone.top} />
          <stop offset="1" stopColor={tone.bottom} />
        </linearGradient>
      </defs>

      {grounded && <ellipse className="piece-ground" cx="22.5" cy="40.6" rx="13.5" ry="2.6" />}

      <g fill="none" stroke={outline} strokeLinecap="round" strokeLinejoin="round">
        {/* Halo de contraste (solo piezas oscuras) */}
        {tone.rim && (
          <g className="piece-rim" stroke={tone.rim} strokeOpacity={0.9} strokeWidth={5.6}>
            {art.strokes?.map((d, i) => <path key={`ro${i}`} d={d} />)}
            {art.body.map((d, i) => <path key={`rb${i}`} d={d} />)}
          </g>
        )}

        {/* Silueta: contorno grueso por debajo (efecto pegatina) */}
        <g strokeWidth={3.4}>
          {art.strokes?.map((d, i) => <path key={`so${i}`} d={d} />)}
          {art.body.map((d, i) => <path key={`bo${i}`} d={d} />)}
        </g>

        {/* Cuerpo */}
        <g fill={`url(#${gradId})`} strokeWidth={1.6}>
          {art.body.map((d, i) => <path key={`b${i}`} d={d} />)}
        </g>
        {art.strokes?.map((d, i) => <path key={`s${i}`} d={d} strokeWidth={2.2} />)}

        {/* Detalles interiores */}
        {art.details?.map((d, i) => (
          <path key={`d${i}`} d={d} stroke={tone.detail} strokeWidth={1.5} />
        ))}
        {art.dots?.map((d, i) => (
          <path key={`p${i}`} d={d} fill={tone.detail} stroke={tone.detail} strokeWidth={1.2} />
        ))}

        {/* Brillo */}
        {art.shine && <path d={art.shine} stroke={tone.shine} strokeWidth={1.6} />}
      </g>
    </svg>
  );
};
