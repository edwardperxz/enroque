import React, { Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { SECTIONS } from '../sections';
import { SectionCard } from '../SectionCard';
import { StatsStrip } from '../StatsStrip';
import { RecentGames } from '../RecentGames';
import { ExploreLinks } from '../ExploreLinks';
import { greetingKey, type useDashboardData } from '../useDashboardData';

const KnightScene = lazy(() => import('../three/KnightScene'));

type Data = ReturnType<typeof useDashboardData>;

export const KnightHero: React.FC<{ data: Data }> = ({ data }) => {
  const { t } = useTranslation();
  const play = SECTIONS.filter((s) => s.group === 'play');

  return (
    <div className="dsh-variant dsh-knight">
      <header className="dsh-hero">
        <div className="dsh-hero-text">
          <span className="dsh-kicker">{t('dashboard:hero.kicker')}</span>
          <h1 className="dsh-hero-title">{t(greetingKey(), { username: data.user?.username })}</h1>
        </div>
        <div className="dsh-hero-stage">
          <div className="dsh-hero-halo" aria-hidden="true" />
          <Suspense fallback={<img src="/logo-principal.svg" alt="" className="dsh-stage-fallback" />}>
            <KnightScene />
          </Suspense>
          <small className="dsh-stage-hint">{t('dashboard:hero.knightHint')}</small>
        </div>
      </header>

      <div className="dsh-grid dsh-grid--play">
        {play.map((s, i) => <SectionCard key={s.id} section={s} index={i} />)}
      </div>

      <StatsStrip stats={data.stats} />

      <ExploreLinks />

      <RecentGames games={data.recent.slice(0, 3)} loading={data.loadingRecent} />
    </div>
  );
};
