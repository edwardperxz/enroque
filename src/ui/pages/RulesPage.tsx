import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import {
  ArrowsClockwise, BookOpen, Cards, Checkerboard, CheckCircle, Crown, Play, Shield, ShieldCheck, Skull, Sword, Timer,
} from '@phosphor-icons/react';
import { soundManager } from '../../services/soundManager';
import { useAuth } from '../../contexts/AuthContext';
import { SafeHTML } from '../components/SafeHTML';
import { PageHeader } from '../components/PageHeader';
import { InfoSection } from '../components/InfoSection';
import { CardGuide, deckCards } from '../components/CardGuide';
import { BrandCard } from '../components/BrandCard';
import BackButton from '../components/BackButton';

const SECTIONS = ['setup', 'objective', 'turnFlow', 'cards', 'chessRules', 'kingCapture', 'time'] as const;
type SectionId = (typeof SECTIONS)[number];

export const RulesPage: React.FC = () => {
  const { t } = useTranslation('rules');
  const auth = useAuth();
  const isAuthenticated = auth?.isAuthenticated ?? false;
  const [active, setActive] = useState<SectionId>('setup');

  useEffect(() => {
    soundManager.init();
  }, []);

  // Resalta en el índice la sección que se está leyendo
  useEffect(() => {
    const els = SECTIONS.map((id) => document.getElementById(`rules-${id}`)).filter(Boolean) as HTMLElement[];
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id.replace('rules-', '') as SectionId);
      },
      { rootMargin: '-20% 0px -60% 0px' },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  const goTo = (id: SectionId) => (e: React.MouseEvent) => {
    e.preventDefault();
    document.getElementById(`rules-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setActive(id);
  };

  const steps = t('turnFlow.steps', { returnObjects: true }) as string[];
  const chessItems = t('chessRules.items', { returnObjects: true }) as string[];
  const kingItems = t('kingCapture.items', { returnObjects: true }) as string[];
  const quick = t('quick.steps', { returnObjects: true }) as { title: string; text: string }[];
  const quickCards = [
    <BrandCard key="1" kind="number" color="blue" value={1} className="ip-quick-card" />,
    <BrandCard key="2" kind="number" color="green" value={2} className="ip-quick-card" />,
    <BrandCard key="3" kind="number" color="red" value={3} className="ip-quick-card" />,
  ];

  return (
    <div className="ip-page">
      <div className="ip-container">
        <BackButton />
        <PageHeader icon={BookOpen} color="green" kicker={t('common:pageKicker.rules')} title={t('title')} subtitle={t('intro')} />

        {/* En 30 segundos */}
        <section className="ip-quick" aria-labelledby="rules-quick-title">
          <h2 id="rules-quick-title" className="ip-eyebrow">{t('quick.title')}</h2>
          <ol className="ip-quick-steps">
            {quick.map((s, i) => (
              <li key={i} className="ip-quick-step">
                {quickCards[i]}
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className="ip-layout">
          <nav className="ip-toc" aria-label={t('toc')}>
            <span className="ip-toc-title">{t('toc')}</span>
            {SECTIONS.map((id) => (
              <a key={id} href={`#rules-${id}`} onClick={goTo(id)} className={active === id ? 'is-active' : ''}>
                {t(`sections.${id}`)}
              </a>
            ))}
          </nav>

          <div className="ip-sections">
            <div className="ip-pair">
              <InfoSection id="rules-setup" icon={Shield} tone="wild" title={t('sections.setup')}>
                <SafeHTML html={t('setup.text')} as="p" />
              </InfoSection>
              <InfoSection id="rules-objective" icon={Crown} tone="yellow" title={t('sections.objective')}>
                <SafeHTML html={t('objective.text')} as="p" />
              </InfoSection>
            </div>

            <InfoSection id="rules-turnFlow" icon={ArrowsClockwise} tone="blue" title={t('sections.turnFlow')}>
              <ol className="ip-steps">
                {steps.map((step, i) => (
                  <li key={i} className="ip-step">
                    <span className="ip-step-num" aria-hidden="true">{i + 1}</span>
                    <SafeHTML html={step} as="p" />
                  </li>
                ))}
              </ol>
            </InfoSection>

            <InfoSection id="rules-cards" icon={Cards} tone="red" title={t('sections.cards')}>
              <p className="ip-lead">{t('cardsIntro')}</p>
              <CardGuide cards={deckCards(t, 'rules')} />
            </InfoSection>

            <InfoSection id="rules-chessRules" icon={Checkerboard} tone="green" title={t('sections.chessRules')}>
              <p>{t('chessRules.text')}</p>
              <ul className="ip-checks">
                {chessItems.map((item, i) => (
                  <li key={i}>
                    <CheckCircle size={20} weight="fill" aria-hidden="true" />
                    <SafeHTML html={item} as="span" />
                  </li>
                ))}
              </ul>
            </InfoSection>

            <InfoSection id="rules-kingCapture" icon={Sword} tone="red" title={t('sections.kingCapture')}>
              <p>{t('kingCapture.intro')}</p>
              <div className="ip-outcomes">
                <div className="ip-outcome ip-outcome--good">
                  <ShieldCheck size={28} weight="fill" aria-hidden="true" />
                  <SafeHTML html={kingItems[0] ?? ''} as="p" />
                </div>
                <div className="ip-outcome ip-outcome--bad">
                  <Skull size={28} weight="fill" aria-hidden="true" />
                  <SafeHTML html={kingItems[1] ?? ''} as="p" />
                </div>
              </div>
            </InfoSection>

            <InfoSection id="rules-time" icon={Timer} tone="yellow" title={t('sections.time')}>
              <div className="ip-timer">
                <span className="ip-timer-clock" aria-hidden="true">3:00</span>
                <SafeHTML html={t('time.text')} as="p" />
              </div>
            </InfoSection>
          </div>
        </div>

        <section className="ip-cta">
          <div className="ip-cta-cards" aria-hidden="true">
            <BrandCard kind="wild" />
            <BrandCard kind="number" color="yellow" value={5} />
          </div>
          <div className="ip-cta-text">
            <h2>{t('cta.title')}</h2>
            <p>{t('cta.text')}</p>
          </div>
          <div className="ip-cta-actions">
            <Link to={isAuthenticated ? '/play-ai' : '/register'} className="btn-primary ip-btn" onClick={() => soundManager.play('button-click')}>
              <Play size={18} weight="fill" /> {isAuthenticated ? t('cta.playAi') : t('playNow')}
            </Link>
            <Link to="/rankings" className="ip-btn-ghost">
              {t('cta.rankings')}
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
};
