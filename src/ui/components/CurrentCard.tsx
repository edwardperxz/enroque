import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { GameCard } from '../../cards/card';

interface CurrentCardProps {
  card: GameCard | null;
}

/** Mapea el tipo de carta a su representación visual del juego. */
const getCardFace = (card: GameCard | null): React.ReactNode => {
  if (!card) return null;
  switch (card.type) {
    case 'number':
      return <span className="ucv-face">{card.value}</span>;
    case 'reverse':
      return (
        <span className="ucv-face">
          <svg className="ucv-icon ucv-icon-rev" viewBox="0 0 50 50">
            {/* Flecha superior-derecha curvándose a la izquierda */}
            <path d="M 12 25 A 13 13 0 0 1 34 15" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round"/>
            <path d="M 32 8 L 37 16 L 28 18 Z" fill="currentColor"/>
            {/* Flecha inferior-izquierda curvándose a la derecha */}
            <path d="M 38 25 A 13 13 0 0 1 16 35" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round"/>
            <path d="M 18 42 L 13 34 L 22 32 Z" fill="currentColor"/>
          </svg>
        </span>
      );
    case 'skip':
      return (
        <span className="ucv-face">
          <svg className="ucv-icon ucv-icon-skip" viewBox="0 0 50 50">
            <circle className="ucv-icon-skip-ring" cx="25" cy="25" r="15" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round"/>
            <line className="ucv-icon-skip-bar" x1="13" y1="13" x2="37" y2="37" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round"/>
          </svg>
        </span>
      );
    case 'draw-two':
      return <span className="ucv-face ucv-bold">+2</span>;
    case 'wild':
      return (
        <span className="ucv-face ucv-wild-face">
          <img src="/logo-principal.svg" alt="Wild" className="ucv-wild-logo" />
        </span>
      );
    default:
      return <span className="ucv-face">{card.value ?? ''}</span>;
  }
};

const getCardLabel = (card: GameCard | null, t: (key: string) => string): string => {
  if (!card) return '';
  switch (card.type) {
    case 'reverse': return t('common:cardLabels.reverse');
    case 'skip': return t('common:cardLabels.skip');
    case 'draw-two': return t('common:cardLabels.plus2Revive');
    case 'wild': return t('common:cardLabels.wild');
    default: return '';
  }
};

/** Corner symbol renderer */
const CardCorner: React.FC<{ cardType: string; value?: string | number }> = ({ cardType, value }) => {
  switch (cardType) {
    case 'number':
      return <span>{value}</span>;
    case 'skip':
      return <span>⊘</span>;
    case 'reverse':
      return <span>⟲</span>;
    case 'draw-two':
      return <span>+2</span>;
    case 'wild':
      return <span>★</span>;
    default:
      return <span>{value ?? ''}</span>;
  }
};

/** Renderiza una carta fiel al brandbook: color plano, óvalo blanco, esquinas. */
const GameCardVisual: React.FC<{ card: GameCard; isDrawing: boolean }> = ({ card, isDrawing }) => {
  const isSpecial = card.type !== 'number';
  const isWild = card.type === 'wild';
  const face = getCardFace(card);
  const corner = <CardCorner cardType={card.type} value={card.type === 'number' ? card.value : undefined} />;

  return (
    <div className={`ucv ${isWild ? 'wild' : card.color} ${isSpecial ? 'ucv-special' : ''} ${isDrawing ? 'ucv-drawing' : ''}`}>
      <span className="ucv-corner ucv-corner-tl">{corner}</span>
      {face}
      <span className="ucv-corner ucv-corner-br">{corner}</span>
    </div>
  );
};

export const CurrentCard: React.FC<CurrentCardProps> = ({ card }) => {
  const { t } = useTranslation();
  const [isDrawing, setIsDrawing] = useState(false);
  const [displayedCard, setDisplayedCard] = useState<GameCard | null>(null);

  useEffect(() => {
    if (card && card !== displayedCard) {
      setIsDrawing(true);
      const timer = setTimeout(() => {
        setDisplayedCard(card);
        setIsDrawing(false);
      }, 600);
      return () => clearTimeout(timer);
    } else if (!card) {
      setDisplayedCard(null);
    }
  }, [card]);

  if (!displayedCard && !isDrawing) {
    return null;
  }

  const cardToShow = displayedCard || card;
  if (!cardToShow) return null;

  return (
    <div className="current-card-compact">
      <GameCardVisual card={cardToShow} isDrawing={isDrawing} />
      {cardToShow.type !== 'number' && (
        <div className="card-effect-label fade-in">
          {getCardLabel(cardToShow, t)}
        </div>
      )}
    </div>
  );
};
