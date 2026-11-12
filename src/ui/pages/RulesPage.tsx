import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { soundManager } from '../../services/soundManager';
import { GameCardsGrid, defaultGameCards } from '../components/GameCardsGrid';
import { SafeHTML } from '../components/SafeHTML';
import { PageHeader } from '../components/PageHeader';
import { BookOpen } from '@phosphor-icons/react';
import BackButton from '../components/BackButton';

export const RulesPage: React.FC = () => {
  const { t } = useTranslation('rules');
  const navigate = useNavigate();

  useEffect(() => {
    soundManager.init();
  }, []);

  return (
    <div className="rules-page">
      <div className="rules-container">
        <BackButton />

        <PageHeader icon={BookOpen} color="green" kicker={t('common:pageKicker.rules')} title={t('title')} subtitle={t('intro')} />

        <div className="rules-content">
          <section className="rules-section">
            <h2>{t('sections.setup')}</h2>
            <SafeHTML html={t('setup.text')} as="p" />
          </section>

          <section className="rules-section">
            <h2>{t('sections.objective')}</h2>
            <SafeHTML html={t('objective.text')} as="p" />
          </section>

          <section className="rules-section">
            <h2>{t('sections.turnFlow')}</h2>
            <ol>
              {(t('turnFlow.steps', { returnObjects: true }) as string[]).map((step, i) => (
                <SafeHTML key={i} html={step} as="li" />
              ))}
            </ol>
          </section>

          <section className="rules-section">
            <h2>{t('sections.cards')}</h2>
            <GameCardsGrid cards={defaultGameCards(t)} />
          </section>

          <section className="rules-section">
            <h2>{t('sections.chessRules')}</h2>
            <p>{t('chessRules.text')}</p>
            <ul>
            {(t('chessRules.items', { returnObjects: true }) as string[]).map((item, i) => (
                <SafeHTML key={i} html={item} as="li" />
              ))}
            </ul>
          </section>

          <section className="rules-section">
            <h2>{t('sections.kingCapture')}</h2>
            <p>{t('kingCapture.intro')}</p>
            <ul>
            {(t('kingCapture.items', { returnObjects: true }) as string[]).map((item, i) => (
                <SafeHTML key={i} html={item} as="li" />
              ))}
            </ul>
          </section>

          <section className="rules-section">
            <h2>{t('sections.time')}</h2>
            <SafeHTML html={t('time.text')} as="p" />
          </section>
        </div>

        <button onClick={() => navigate('/')} className="rules-cta-btn">
          {t('playNow')}
        </button>
      </div>
    </div>
  );
};
