import React, { Suspense, lazy } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { GlobeSimple, Robot } from '@phosphor-icons/react';
import { SECTIONS } from '../sections';
import { SectionCard } from '../SectionCard';
import { StatsStrip } from '../StatsStrip';
import { RecentGames } from '../RecentGames';
import { greetingKey, type useDashboardData } from '../useDashboardData';

const KnightScene = lazy(() => import('../three/KnightScene'));

type Data = ReturnType<typeof useDashboardData>;

export const KnightHero: React.FC<{ data: Data }> = ({ data }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const play = SECTIONS.filter((s) => s.group === 'play');
  const explore = SECTIONS.filter((s) => s.group === 'explore');

  return (
    <div className="dsh-variant dsh-knight">
      <header className="dsh-hero">
        <div className="dsh-hero-text">
          <span className="dsh-kicker">{t('dashboard:hero.kicker')}</span>
          <h1 className="dsh-hero-title">{t(greetingKey(), { username: data.user?.username })}</h1>
          <p className="dsh-hero-sub">{t('dashboard:hero.subtitle')}</p>
          <div className="dsh-hero-actions">
            <button type="button" className="dsh-btn dsh-btn--red dsh-btn--xl" onClick={() => navigate('/matchmaking')}>
              <GlobeSimple size={22} weight="fill" /> {t('dashboard:hero.playNow')}
            </button>
            <button type="button" className="dsh-btn dsh-btn--ghost dsh-btn--xl" onClick={() => navigate('/play-ai')}>
              <Robot size={22} weight="fill" /> {t('dashboard:sections.ai.cta')}
            </button>
          </div>
        </div>
        <div className="dsh-hero-stage">
          <div className="dsh-hero-halo" aria-hidden="true" />
          <Suspense fallback={<img src="/logo-principal.svg" alt="" className="dsh-stage-fallback" />}>
            <KnightScene />
          </Suspense>
          <small className="dsh-stage-hint">{t('dashboard:hero.knightHint')}</small>
        </div>
      </header>

      <StatsStrip stats={data.stats} />

      <h2 className="dsh-section-title">{t('dashboard:groups.play')}</h2>
      <div className="dsh-grid dsh-grid--play">
        {play.map((s, i) => <SectionCard key={s.id} section={s} index={i} />)}
      </div>

      <div className="dsh-split">
        <div>
          <h2 className="dsh-section-title">{t('dashboard:groups.explore')}</h2>
          <div className="dsh-grid dsh-grid--explore">
            {explore.map((s, i) => <SectionCard key={s.id} section={s} size="sm" index={i} />)}
          </div>
        </div>
        <RecentGames games={data.recent} loading={data.loadingRecent} />
      </div>
    </div>
  );
};
