import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { GameCard } from '../../../cards/card';

interface Props {
  card: GameCard | null;
  /** Ejército que controla el jugador local ahora (cambia con cada Reverse). */
  controlled: 'white' | 'black' | null;
  /** Rescate del rey con Wild (señal incrementada por la página). */
  rescueSignal?: number;
}

/** Animación corta (~1,2 s) al salir una carta especial. */
export const SpecialCardToast: React.FC<Props> = ({ card, controlled, rescueSignal = 0 }) => {
  const { t } = useTranslation('game');
  const [text, setText] = useState<string | null>(null);
  const lastId = useRef<string | null | undefined>(undefined);
  const lastRescue = useRef(rescueSignal);
  const hide = useRef<number | undefined>(undefined);

  const show = (msg: string) => {
    setText(msg);
    window.clearTimeout(hide.current);
    hide.current = window.setTimeout(() => setText(null), 1200);
  };
  useEffect(() => () => window.clearTimeout(hide.current), []);

  useEffect(() => {
    const id = card?.id ?? null;
    const first = lastId.current === undefined;
    if (id === lastId.current) return;
    lastId.current = id;
    if (first || !card) return;
    const army = controlled ? t(`cards.army.${controlled}`) : '';
    if (card.type === 'reverse') show(t('cards.reverse', { army }));
    else if (card.type === 'skip') show(t('cards.skip'));
    else if (card.type === 'draw-two') show(t('cards.drawTwo'));
    else if (card.type === 'wild') show(t('cards.wild'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card?.id]);

  useEffect(() => {
    if (rescueSignal !== lastRescue.current) { lastRescue.current = rescueSignal; show(t('cards.rescue')); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rescueSignal]);

  if (!text) return null;
  return <div className="special-card-toast" role="status" aria-live="polite">{text}</div>;
};
