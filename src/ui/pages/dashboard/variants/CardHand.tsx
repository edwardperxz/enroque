import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SECTIONS, type SectionId } from '../sections';
import { StatsStrip } from '../StatsStrip';
import { RecentGames } from '../RecentGames';
import { greetingKey, type useDashboardData } from '../useDashboardData';
import { HandFan } from './hand/HandCard';
import './hand/hand.css';

type Data = ReturnType<typeof useDashboardData>;

const PLAY = SECTIONS.filter((s) => s.group === 'play');
const EXPLORE = SECTIONS.filter((s) => s.group === 'explore');

/** Estilo "Mano de cartas": cada sección es una carta que se voltea para mostrar su acción. */
export const CardHand: React.FC<{ data: Data }> = ({ data }) => {
  const { t } = useTranslation();
  const [flipped, setFlipped] = useState<SectionId | null>(null);

  // Escape devuelve la carta volteada a la mano
  useEffect(() => {
    if (!flipped) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setFlipped(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [flipped]);

  return (
    <div className="dsh-variant dsh-hand">
      <header className="dsh-hero dsh-hero--compact">
        <img src="/logo-principal.svg" alt="ENROQUE" className="dsh-hero-logo" />
        <div className="dsh-hero-text">
          <span className="dsh-kicker">{t('dashboard:hero.kicker')}</span>
          <h1 className="dsh-hero-title">{t(greetingKey(), { username: data.user?.username })}</h1>
          <p className="dsh-hero-sub">{t('dashboard:hand.instructions')}</p>
        </div>
      </header>

      <StatsStrip stats={data.stats} variant="deck" />

      <section className="dsh-hand-table">
        <h2 className="dsh-section-title">{t('dashboard:groups.play')}</h2>
        <HandFan sections={PLAY} size="lg" flipped={flipped} onFlip={setFlipped} />

        <h2 className="dsh-section-title">{t('dashboard:groups.explore')}</h2>
        <HandFan sections={EXPLORE} size="md" flipped={flipped} onFlip={setFlipped} />
      </section>

      <RecentGames games={data.recent} loading={data.loadingRecent} variant="discard" />
    </div>
  );
};
