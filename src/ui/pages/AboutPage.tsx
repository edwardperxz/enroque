import React, { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { soundManager } from '../../services/soundManager';
import { GameCardsGrid, aboutGameCards } from '../components/GameCardsGrid';
import { SafeHTML } from '../components/SafeHTML';
import BackButton from '../components/BackButton';

export const AboutPage: React.FC = () => {
  const { t } = useTranslation('about');
  const navigate = useNavigate();

  useEffect(() => {
    soundManager.init();
  }, []);

  return (
    <div className="about-page">
      <div className="about-container">
        <BackButton />

        <div className="about-header">
          <img src="/wordmark.svg" alt="ENROQUE" className="about-wordmark" aria-hidden="true" />
          <h1 className="about-title">{t('title')}</h1>
        </div>

        <div className="about-content">
          <section className="about-section">
            <h2>{t('whatIs')}</h2>
            <p>{t('whatIsText')}</p>
          </section>

          <section className="about-section">
            <h2>{t('concept')}</h2>
            <p>{t('conceptText')}</p>
          </section>

          <section className="about-section">
            <h2>{t('philosophy')}</h2>
            <ul>
              {(t('philosophyItems', { returnObjects: true }) as string[]).map((item, i) => (
                <SafeHTML key={i} html={item} as="li" />
              ))}
            </ul>
          </section>

          <section className="about-section">
            <h2>{t('cards')}</h2>
            <p>{t('cardsDescription')}</p>
            <GameCardsGrid cards={aboutGameCards(t)} />
          </section>

          <section className="about-section about-cta-section">
            <h2>{t('rules')}</h2>
            <p>{t('rulesDescription')}</p>
            <button onClick={() => navigate('/rules')} className="about-rules-btn">
              {t('viewRules')}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
};
