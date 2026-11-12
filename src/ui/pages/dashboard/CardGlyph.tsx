import React from 'react';
import type { SectionGlyph } from './sections';

/** Símbolo central de carta (mismo lenguaje visual que CurrentCard). */
export const CardGlyph: React.FC<{ glyph: SectionGlyph; value?: number; className?: string }> = ({ glyph, value, className }) => {
  switch (glyph) {
    case 'reverse':
      return (
        <svg className={className} viewBox="0 0 50 50" aria-hidden="true">
          <path d="M 12 25 A 13 13 0 0 1 34 15" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M 32 8 L 37 16 L 28 18 Z" fill="currentColor" />
          <path d="M 38 25 A 13 13 0 0 1 16 35" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
          <path d="M 18 42 L 13 34 L 22 32 Z" fill="currentColor" />
        </svg>
      );
    case 'skip':
      return (
        <svg className={className} viewBox="0 0 50 50" aria-hidden="true">
          <circle cx="25" cy="25" r="15" fill="none" stroke="currentColor" strokeWidth="5.5" />
          <line x1="14" y1="14" x2="36" y2="36" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round" />
        </svg>
      );
    case 'draw-two':
      return <span className={className} aria-hidden="true">+2</span>;
    case 'wild':
      return (
        <svg className={className} viewBox="0 0 50 50" aria-hidden="true">
          <path d="M25 25 L25 6 A19 19 0 0 1 44 25 Z" fill="#E6262C" />
          <path d="M25 25 L44 25 A19 19 0 0 1 25 44 Z" fill="#0376B7" />
          <path d="M25 25 L25 44 A19 19 0 0 1 6 25 Z" fill="#FED906" />
          <path d="M25 25 L6 25 A19 19 0 0 1 25 6 Z" fill="#04946A" />
          <circle cx="25" cy="25" r="19" fill="none" stroke="#1B1830" strokeWidth="3" />
        </svg>
      );
    default:
      return <span className={className} aria-hidden="true">{value ?? ''}</span>;
  }
};
