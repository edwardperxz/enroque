import React from 'react';

export type BrandCardKind = 'number' | 'reverse' | 'skip' | 'draw-two' | 'wild';
export type BrandCardColor = 'red' | 'blue' | 'green' | 'yellow';

interface BrandCardProps {
  kind: BrandCardKind;
  color?: BrandCardColor;
  value?: number | string;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Carta del juego tal como se ve en la partida (clases .ucv de index.css):
 * color plano, contorno grueso y óvalo blanco inclinado. Solo decorativa.
 */
export const BrandCard: React.FC<BrandCardProps> = ({ kind, color = 'red', value, className = '', style }) => {
  const face = (() => {
    switch (kind) {
      case 'reverse':
        return (
          <span className="ucv-face">
            <svg className="ucv-icon ucv-icon-rev" viewBox="0 0 50 50">
              <path d="M 12 25 A 13 13 0 0 1 34 15" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
              <path d="M 32 8 L 37 16 L 28 18 Z" fill="currentColor" />
              <path d="M 38 25 A 13 13 0 0 1 16 35" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
              <path d="M 18 42 L 13 34 L 22 32 Z" fill="currentColor" />
            </svg>
          </span>
        );
      case 'skip':
        return (
          <span className="ucv-face">
            <svg className="ucv-icon ucv-icon-skip" viewBox="0 0 50 50">
              <circle cx="25" cy="25" r="15" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
              <line x1="13" y1="13" x2="37" y2="37" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
            </svg>
          </span>
        );
      case 'draw-two':
        return <span className="ucv-face ucv-bold">+2</span>;
      case 'wild':
        return (
          <span className="ucv-face ucv-wild-face">
            <img src="/logo-principal.svg" alt="" className="ucv-wild-logo" />
          </span>
        );
      default:
        return <span className="ucv-face">{value}</span>;
    }
  })();

  return (
    <div className={`ucv brand-card ${kind === 'wild' ? 'wild' : color} ${className}`} style={style} aria-hidden="true">
      {face}
    </div>
  );
};

export default BrandCard;
