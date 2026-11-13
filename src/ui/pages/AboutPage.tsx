import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ArrowsClockwise, BookOpen, Cards, Crown, Info, Play, Scales, ShieldCheck, Sparkle } from '@phosphor-icons/react';
import { soundManager } from '../../services/soundManager';
import { useAuth } from '../../contexts/AuthContext';
import { SafeHTML } from '../components/SafeHTML';
import { PageHeader } from '../components/PageHeader';
import { InfoSection, Tone } from '../components/InfoSection';
import { CardGuide, deckCards } from '../components/CardGuide';
import { BrandCard } from '../components/BrandCard';
import BackButton from '../components/BackButton';

const PHILOSOPHY: { icon: typeof Crown; tone: Tone }[] = [
  { icon: Crown, tone: 'yellow' },
  { icon: ArrowsClockwise, tone: 'blue' },
  { icon: Scales, tone: 'red' },
  { icon: ShieldCheck, tone: 'wild' },
];

export const AboutPage: React.FC = () => {
  const { t } = useTranslation('about');
  const auth = useAuth();
  const isAuthenticated = auth?.isAuthenticated ?? false;

  useEffect(() => {
    soundManager.init();
  }, []);

  const philosophy = t('philosophyItems', { returnObjects: true }) as string[];
  const facts = t('facts', { returnObjects: true }) as { value: string; label: string }[];

  return (
    <div className="ip-page">
      <div className="ip-container">
        <BackButton />
        <PageHeader icon={Info} color="blue" kicker={t('common:pageKicker.about')} title={t('title')} subtitle={t('subtitle')} />

        <section className="ip-intro">
          <div className="ip-intro-text">
            <article className="ip-section ip-tone--red">
              <h2 className="ip-h2">{t('whatIs')}</h2>
              <p>{t('whatIsText')}</p>
            </article>
            <article className="ip-section ip-tone--blue">
              <h2 className="ip-h2">{t('concept')}</h2>
              <p>{t('conceptText')}</p>
            </article>
          </div>
          <div className="ip-hero-fan" aria-hidden="true">
            <BrandCard kind="number" color="blue" value={2} />
            <BrandCard kind="reverse" color="green" />
            <BrandCard kind="wild" />
            <BrandCard kind="draw-two" color="yellow" />
            <BrandCard kind="number" color="red" value={5} />
          </div>
        </section>

        <ul className="ip-facts" aria-label={t('factsLabel')}>
          {facts.map((f, i) => (
            <li key={i} className={`ip-fact ip-tone--${(['red', 'blue', 'green', 'yellow'] as const)[i % 4]}`}>
              <b>{f.value}</b>
              <span>{f.label}</span>
            </li>
          ))}
        </ul>

        <InfoSection icon={Sparkle} tone="yellow" title={t('philosophy')}>
          <div className="ip-grid-2">
            {philosophy.map((item, i) => {
              const P = PHILOSOPHY[i % PHILOSOPHY.length];
              const IconCmp = P.icon;
              return (
                <div key={i} className={`ip-tile ip-tone--${P.tone}`}>
                  <span className="ip-mini" aria-hidden="true">
                    <span className="ip-mini-oval">
                      <IconCmp size={20} weight="fill" />
                    </span>
                  </span>
                  <SafeHTML html={item} as="p" />
                </div>
              );
            })}
          </div>
        </InfoSection>

        <InfoSection icon={Cards} tone="red" title={t('cards')}>
          <p className="ip-lead">{t('cardsDescription')}</p>
          <CardGuide cards={deckCards(t, 'about')} compact />
        </InfoSection>

        <section className="ip-cta">
          <div className="ip-cta-cards" aria-hidden="true">
            <BrandCard kind="skip" color="green" />
            <BrandCard kind="number" color="blue" value={4} />
          </div>
          <div className="ip-cta-text">
            <h2>{t('rules')}</h2>
            <p>{t('rulesDescription')}</p>
          </div>
          <div className="ip-cta-actions">
            <Link to="/rules" className="btn-primary ip-btn">
              <BookOpen size={18} weight="fill" /> {t('viewRules')}
            </Link>
            <Link to={isAuthenticated ? '/play-ai' : '/register'} className="ip-btn-ghost">
              <Play size={16} weight="fill" /> {t('cta')}
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
};
