import React from 'react';
import { useTranslation } from 'react-i18next';
import { SafeHTML } from './SafeHTML';
import { BrandCard, BrandCardColor, BrandCardKind } from './BrandCard';

export interface CardGuideItem {
  kind: BrandCardKind;
  color?: BrandCardColor;
  value?: number | string;
  name: string;
  desc: string;
  /** Cuántas hay en el mazo de 42 cartas. */
  count: number;
}

/** Composición del mazo (src/cards/deck.ts): 28 numéricas, 4 Reverse, 4 Skip, 4 +2 y 2 Wild. */
export const DECK_TOTAL = 42;

export const deckCards = (t: (key: string) => string, prefix: 'rules' | 'about'): CardGuideItem[] => {
  const k = prefix === 'rules'
    ? { number: 'cards.number', reverse: 'cards.reverse', skip: 'cards.skip', drawTwo: 'cards.drawTwo', wild: 'cards.wild' }
    : { number: 'cardNumber', reverse: 'cardReverse', skip: 'cardSkip', drawTwo: 'cardDrawTwo', wild: 'cardWild' };
  return [
    { kind: 'number', color: 'red', value: 3, name: t(`${k.number}.name`), desc: t(`${k.number}.desc`), count: 28 },
    { kind: 'reverse', color: 'blue', name: t(`${k.reverse}.name`), desc: t(`${k.reverse}.desc`), count: 4 },
    { kind: 'skip', color: 'green', name: t(`${k.skip}.name`), desc: t(`${k.skip}.desc`), count: 4 },
    { kind: 'draw-two', color: 'yellow', name: t(`${k.drawTwo}.name`), desc: t(`${k.drawTwo}.desc`), count: 4 },
    { kind: 'wild', name: t(`${k.wild}.name`), desc: t(`${k.wild}.desc`), count: 2 },
  ];
};

/** Rejilla de cartas del mazo con su efecto y cuántas hay. */
export const CardGuide: React.FC<{ cards: CardGuideItem[]; compact?: boolean }> = ({ cards, compact }) => {
  const { t } = useTranslation('common');
  return (
    <div className={`ip-cards ${compact ? 'ip-cards--compact' : ''}`}>
      {cards.map((c) => (
        <article key={c.kind} className={`ip-card-tile ip-tone--${c.kind === 'wild' ? 'wild' : c.color}`}>
          <div className="ip-card-visual">
            <BrandCard kind={c.kind} color={c.color} value={c.value} />
          </div>
          <div className="ip-card-body">
            <h3>{c.name}</h3>
            <SafeHTML html={c.desc} as="p" />
            <span className="ip-chip">{t('deckCount', { count: c.count, total: DECK_TOTAL })}</span>
          </div>
        </article>
      ))}
    </div>
  );
};

export default CardGuide;
