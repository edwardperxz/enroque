import React from 'react';
import { ArrowCounterClockwise, Prohibit, Star } from '@phosphor-icons/react';
import { SafeHTML } from './SafeHTML';

export interface GameCardItem {
  icon: React.ReactNode;
  name: string;
  desc: string;
  isWild?: boolean;
}

export interface GameCardsGridProps {
  cards: GameCardItem[];
  className?: string;
}

/**
 * Grid de cartas del juego — reutilizable en RulesPage, AboutPage, etc.
 */
export const GameCardsGrid: React.FC<GameCardsGridProps> = ({ cards, className = '' }) => (
  <div className={`rules-cards-grid ${className}`}>
    {cards.map((card, i) => (
      <div key={i} className={`rule-card${card.isWild ? ' rule-card--wild' : ''}`}>
        <div className="rule-card-icon">{card.icon}</div>
        <h3>{card.name}</h3>
        <SafeHTML html={card.desc} as="p" />
      </div>
    ))}
  </div>
);

/**
 * Cartas predeterminadas del juego (para RulesPage).
 */
export const defaultGameCards = (t: (key: string) => string): GameCardItem[] => [
  { icon: '1-5', name: t('cards.number.name'), desc: t('cards.number.desc') },
  { icon: <ArrowCounterClockwise size={32} weight="fill" />, name: t('cards.reverse.name'), desc: t('cards.reverse.desc') },
  { icon: <Prohibit size={32} weight="fill" />, name: t('cards.skip.name'), desc: t('cards.skip.desc') },
  { icon: '+2', name: t('cards.drawTwo.name'), desc: t('cards.drawTwo.desc') },
  { icon: <Star size={32} weight="fill" />, name: t('cards.wild.name'), desc: t('cards.wild.desc'), isWild: true },
];

/**
 * Cartas simplificadas del juego (para AboutPage).
 */
export const aboutGameCards = (t: (key: string) => string): GameCardItem[] => [
  { icon: '1-5', name: t('cardNumber.name'), desc: t('cardNumber.desc') },
  { icon: <ArrowCounterClockwise size={28} weight="fill" />, name: t('cardReverse.name'), desc: t('cardReverse.desc') },
  { icon: <Prohibit size={28} weight="fill" />, name: t('cardSkip.name'), desc: t('cardSkip.desc') },
  { icon: '+2', name: t('cardDrawTwo.name'), desc: t('cardDrawTwo.desc') },
  { icon: <Star size={28} weight="fill" />, name: t('cardWild.name'), desc: t('cardWild.desc'), isWild: true },
];
