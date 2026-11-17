import React, { Suspense, lazy, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  ArrowRight, Crown, ArrowCounterClockwise, Lightning, Moon, Cards, Strategy,
  Timer, ChartLineUp, Check, GameController, GlobeSimple, Robot, Sparkle, BookOpen,
} from '@phosphor-icons/react';
import { useAuth } from '../../../contexts/AuthContext';
import { LanguageToggle } from '../../components/LanguageToggle';
import { FloatingCardsBg } from '../../components/FloatingCardsBg';
import { CardGlyph } from '../dashboard/CardGlyph';
import { useTilt } from '../dashboard/SectionCard';
import { hasWebGL } from '../dashboard/webgl';
import type { SectionColor, SectionGlyph } from '../dashboard/sections';
import './landing.css';

const KnightScene = lazy(() => import('../dashboard/three/KnightScene'));

const canRender3D = () => {
  try {
    return hasWebGL() && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

type Icon = typeof Crown;

/** Carta de juego grande (CSS 3D) con el lenguaje visual de la marca. */
const PlayingCard: React.FC<{ color: SectionColor; glyph: SectionGlyph; value?: number; className?: string; style?: React.CSSProperties }> = ({
  color, glyph, value, className = '', style,
}) => (
  <span className={`lnd-pcard dsh-c-${color} ${className}`} style={style} aria-hidden="true">
    <span className="lnd-pcard-corner"><CardGlyph glyph={glyph} value={value} className="lnd-pcard-corner-glyph" /></span>
    <span className="lnd-pcard-oval"><CardGlyph glyph={glyph} value={value} className="lnd-pcard-glyph" /></span>
  </span>
);

const FEATURES: { key: string; icon: Icon; color: SectionColor; glyph: SectionGlyph; value?: number }[] = [
  { key: 'chess', icon: Strategy, color: 'blue', glyph: 'number', value: 8 },
  { key: 'cards', icon: Cards, color: 'wild', glyph: 'wild' },
  { key: 'king', icon: Crown, color: 'yellow', glyph: 'number', value: 1 },
  { key: 'reverse', icon: ArrowCounterClockwise, color: 'green', glyph: 'reverse' },
  { key: 'fast', icon: Timer, color: 'red', glyph: 'skip' },
  { key: 'elo', icon: ChartLineUp, color: 'blue', glyph: 'draw-two' },
];

const STEPS: { color: SectionColor }[] = [{ color: 'red' }, { color: 'yellow' }, { color: 'green' }, { color: 'blue' }];

const MODES: { key: string; icon: Icon; color: SectionColor; glyph: SectionGlyph }[] = [
  { key: 'private', icon: GameController, color: 'blue', glyph: 'reverse' },
  { key: 'ranked', icon: GlobeSimple, color: 'red', glyph: 'draw-two' },
  { key: 'ai', icon: Robot, color: 'wild', glyph: 'wild' },
];

const BADGES: { key: string; icon: Icon; color: SectionColor }[] = [
  { key: 'firstKing', icon: Crown, color: 'yellow' },
  { key: 'reverseMaster', icon: ArrowCounterClockwise, color: 'green' },
  { key: 'unstreak', icon: Lightning, color: 'red' },
  { key: 'nightStrategist', icon: Moon, color: 'wild' },
];

const FeatureCard: React.FC<{ f: (typeof FEATURES)[number]; index: number }> = ({ f, index }) => {
  const { t } = useTranslation();
  const tilt = useTilt<HTMLElement>(10);
  const Icon = f.icon;
  return (
    <article className={`lnd-feature dsh-c-${f.color}`} style={{ '--i': index } as React.CSSProperties} {...tilt}>
      <div className="lnd-feature-inner">
        <span className="lnd-feature-shine" aria-hidden="true" />
        <span className={`dsh-minicard dsh-minicard--md dsh-c-${f.color}`} aria-hidden="true">
          <CardGlyph glyph={f.glyph} value={f.value} className="dsh-minicard-glyph" />
        </span>
        <h3 className="lnd-feature-title"><Icon size={20} weight="fill" /> {t(`landing:features.${f.key}.title`)}</h3>
        <p className="lnd-feature-desc">{t(`landing:features.${f.key}.desc`)}</p>
      </div>
    </article>
  );
};

export const LandingPage: React.FC = () => {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();
  const show3D = useMemo(canRender3D, []);

  // Sin sesión, lo primero es probar: una partida contra la IA sin registrarse.
  const primaryCta = isAuthenticated
    ? { to: '/dashboard', label: t('landing:hero.playNow') }
    : { to: '/probar', label: t('landing:hero.tryNow') };

  return (
    <div className="lnd-page">
      <FloatingCardsBg />

      {/* Barra superior */}
      <header className="lnd-topbar">
        <Link to="/" className="lnd-brand" aria-label="ENROQUE">
          <img src="/logo-mark.svg" alt="" className="lnd-brand-logo" />
          <img src="/wordmark-tight.svg" alt="ENROQUE" className="lnd-brand-wordmark" />
        </Link>
        <nav className="lnd-nav">
          <LanguageToggle />
          <Link to="/rules" className="lnd-nav-link">{t('landing:nav.rules')}</Link>
          <Link to="/about" className="lnd-nav-link">{t('landing:nav.about')}</Link>
          {isAuthenticated ? (
            <Link to="/dashboard" className="dsh-btn dsh-btn--yellow lnd-nav-btn">{t('landing:nav.dashboard')}</Link>
          ) : (
            <>
              <Link to="/login" className="lnd-nav-link lnd-nav-login">{t('landing:nav.login')}</Link>
              <Link to="/register" className="dsh-btn dsh-btn--yellow lnd-nav-btn">{t('landing:nav.register')}</Link>
            </>
          )}
        </nav>
      </header>

      <main className="lnd-main">
        {/* Héroe */}
        <section className="lnd-hero">
          <div className="lnd-hero-text">
            <span className="dsh-kicker">{t('landing:hero.kicker')}</span>
            <h1 className="lnd-hero-title">{t('landing:hero.title')}</h1>
            <p className="lnd-hero-sub">{t('landing:hero.subtitle')}</p>
            <div className="lnd-hero-actions">
              <Link to={primaryCta.to} className="dsh-btn dsh-btn--red dsh-btn--xl">
                {primaryCta.label} <ArrowRight size={20} weight="bold" />
              </Link>
              {!isAuthenticated && (
                <Link to="/register" className="dsh-btn dsh-btn--ghost dsh-btn--xl">{t('landing:hero.startPlaying')}</Link>
              )}
            </div>
            <ul className="lnd-chips">
              {(['free', 'realtime', 'ai'] as const).map((k) => (
                <li key={k} className="lnd-chip"><Check size={14} weight="bold" /> {t(`landing:hero.chips.${k}`)}</li>
              ))}
            </ul>
          </div>

          <div className="lnd-hero-stage">
            <div className="dsh-hero-halo" aria-hidden="true" />
            {show3D ? (
              <>
                <Suspense fallback={<img src="/logo-principal.svg" alt="" className="dsh-stage-fallback" />}>
                  <KnightScene />
                </Suspense>
                <small className="dsh-stage-hint">{t('landing:hero.knightHint')}</small>
              </>
            ) : (
              <div className="lnd-static-stage" aria-hidden="true">
                <PlayingCard color="red" glyph="draw-two" className="lnd-static-card lnd-static-card--l" />
                <PlayingCard color="blue" glyph="reverse" className="lnd-static-card lnd-static-card--r" />
                <img src="/logo-principal.svg" alt="" className="lnd-static-logo" />
              </div>
            )}
          </div>
        </section>

        {/* Cómo se juega: 4 cartas repartidas */}
        <section className="lnd-section">
          <header className="lnd-section-head">
            <span className="dsh-kicker">{t('landing:howto.kicker')}</span>
            <h2 className="lnd-section-title">{t('landing:howto.title')}</h2>
          </header>
          <ol className="lnd-steps">
            {STEPS.map((s, i) => (
              <li key={i} className={`lnd-step dsh-c-${s.color}`} style={{ '--i': i } as React.CSSProperties}>
                <PlayingCard color={s.color} glyph="number" value={i + 1} className="lnd-step-card" />
                <h3 className="lnd-step-title">{t(`landing:howto.step${i + 1}.title`)}</h3>
                <p className="lnd-step-desc">{t(`landing:howto.step${i + 1}.desc`)}</p>
              </li>
            ))}
          </ol>
          <div className="lnd-center">
            <Link to="/rules" className="dsh-btn dsh-btn--blue">
              <BookOpen size={18} weight="fill" /> {t('landing:howto.fullRules')}
            </Link>
          </div>
        </section>

        {/* Características */}
        <section className="lnd-section">
          <header className="lnd-section-head">
            <span className="dsh-kicker">{t('landing:features.kicker')}</span>
            <h2 className="lnd-section-title">{t('landing:features.title')}</h2>
          </header>
          <div className="lnd-features">
            {FEATURES.map((f, i) => <FeatureCard key={f.key} f={f} index={i} />)}
          </div>
        </section>

        {/* Modos */}
        <section className="lnd-section">
          <header className="lnd-section-head">
            <span className="dsh-kicker">{t('landing:modes.kicker')}</span>
            <h2 className="lnd-section-title">{t('landing:modes.title')}</h2>
          </header>
          <div className="lnd-modes">
            {MODES.map((m, i) => {
              const Icon = m.icon;
              return (
                <article key={m.key} className={`lnd-mode dsh-c-${m.color}`} style={{ '--i': i } as React.CSSProperties}>
                  <div className="lnd-mode-top">
                    <PlayingCard color={m.color} glyph={m.glyph} className="lnd-mode-card" />
                    <Icon size={28} weight="fill" className="lnd-mode-icon" />
                  </div>
                  <h3 className="lnd-mode-title">{t(`landing:modes.${m.key}.title`)}</h3>
                  <p className="lnd-mode-desc">{t(`landing:modes.${m.key}.desc`)}</p>
                  <ul className="lnd-mode-list">
                    {[0, 1, 2].map((n) => (
                      <li key={n}><Check size={14} weight="bold" /> {t(`landing:modes.${m.key}.list.${n}`)}</li>
                    ))}
                  </ul>
                </article>
              );
            })}
          </div>
        </section>

        {/* Logros */}
        <section className="lnd-section">
          <header className="lnd-section-head">
            <span className="dsh-kicker">{t('landing:badges.kicker')}</span>
            <h2 className="lnd-section-title">{t('landing:badges.title')}</h2>
            <p className="lnd-section-sub">{t('landing:badges.subtitle')}</p>
          </header>
          <ul className="lnd-badges">
            {BADGES.map((b, i) => {
              const Icon = b.icon;
              return (
                <li key={b.key} className={`lnd-badge dsh-c-${b.color}`} style={{ '--i': i } as React.CSSProperties}>
                  <span className="lnd-medal" aria-hidden="true">
                    <span className="lnd-medal-face"><Icon size={34} weight="fill" /></span>
                  </span>
                  <h3 className="lnd-badge-name">{t(`landing:badges.${b.key}.name`)}</h3>
                  <p className="lnd-badge-desc">{t(`landing:badges.${b.key}.desc`)}</p>
                </li>
              );
            })}
          </ul>
        </section>

        {/* CTA final */}
        <section className="lnd-cta">
          <div className="lnd-cta-cards" aria-hidden="true">
            <PlayingCard color="yellow" glyph="number" value={7} className="lnd-cta-card" style={{ '--o': -1.5 } as React.CSSProperties} />
            <PlayingCard color="green" glyph="skip" className="lnd-cta-card" style={{ '--o': -0.5 } as React.CSSProperties} />
            <PlayingCard color="red" glyph="draw-two" className="lnd-cta-card" style={{ '--o': 0.5 } as React.CSSProperties} />
            <PlayingCard color="wild" glyph="wild" className="lnd-cta-card" style={{ '--o': 1.5 } as React.CSSProperties} />
          </div>
          <h2 className="lnd-cta-title"><Sparkle size={28} weight="fill" /> {t('landing:cta.title')}</h2>
          <p className="lnd-cta-sub">{t('landing:cta.subtitle')}</p>
          <Link to={isAuthenticated ? '/dashboard' : '/register'} className="dsh-btn dsh-btn--red dsh-btn--xl">
            {isAuthenticated ? t('landing:cta.dashboard') : t('landing:cta.createAccount')} <ArrowRight size={20} weight="bold" />
          </Link>
          {!isAuthenticated && (
            <Link to="/probar" className="dsh-btn dsh-btn--ghost dsh-btn--xl lnd-cta-try">{t('landing:cta.tryNow')}</Link>
          )}
        </section>
      </main>

      <footer className="lnd-footer">
        <img src="/wordmark.svg" alt="ENROQUE" className="lnd-footer-wordmark" />
        <span className="lnd-footer-tagline">{t('landing:footer.tagline')}</span>
        <nav className="lnd-footer-nav">
          <Link to="/rules">{t('landing:nav.rules')}</Link>
          <Link to="/about">{t('landing:nav.about')}</Link>
        </nav>
      </footer>
    </div>
  );
};
