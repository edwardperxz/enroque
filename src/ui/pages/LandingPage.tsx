import React from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { Crown, ArrowCounterClockwise, Lightning, Trophy, Moon } from '@phosphor-icons/react';
import { LanguageToggle } from '../components/LanguageToggle';

export const LandingPage: React.FC = () => {
  const { t } = useTranslation();
  const { isAuthenticated } = useAuth();

  return (
    <>
    <div className="landing-page">
      {/* Hero Section */}
      <section className="hero-section">
        <div className="hero-content">
          <div className="hero-brand">
            <img src="/logo-principal.svg" alt="ENROQUE" className="hero-logo-img" />
            <img src="/wordmark.svg" alt="ENROQUE" className="hero-wordmark" />
          </div>
          <h1 className="hero-title">
            {t('landing:hero.title')}
          </h1>
          <p className="hero-subtitle">
            {t('landing:hero.subtitle')}
          </p>
          <div className="hero-buttons">
            {isAuthenticated ? (
              <Link to="/dashboard" className="btn-red btn-large">
                {t('landing:hero.playNow')}
              </Link>
            ) : (
              <>
                <Link to="/register" className="btn-red btn-large">
                  {t('landing:hero.startPlaying')}
                </Link>
                <Link to="/login" className="btn-blue btn-large">
                  {t('landing:hero.login')}
                </Link>
              </>
            )}
          </div>
        </div>
        <div className="hero-visual">
          <div className="hero-scene">
            {/* Fondo con patrón de tablero de ajedrez */}
            <div className="hero-scene-bg">
              <div className="hero-scene-board" />
              <div className="hero-scene-shadow" />
              <div className="hero-scene-coords" />
              <div className="hero-scene-grid">
                {Array.from({ length: 64 }).map((_, i) => {
                  const row = Math.floor(i / 8);
                  const col = i % 8;
                  const isLight = (row + col) % 2 === 0;
                  return (
                    <div key={i} className={`hero-scene-cell ${isLight ? 'light' : 'dark'}`} />
                  );
                })}
              </div>
            </div>

            {/* Partículas decorativas flotantes */}
            <div className="hero-particles">
              <span className="particle particle-1" />
              <span className="particle particle-2" />
              <span className="particle particle-3" />
              <span className="particle particle-4" />
              <span className="particle particle-5" />
            </div>

            <div className="hero-card-stack">
              {/* Carta roja — Skip (prohibición cartoon) */}
              <div className="game-card game-card--red hero-card-primary">
                <span className="game-card__corner">⊘</span>
                <div className="game-card__face">
                  <svg className="icon-skip" viewBox="0 0 50 50" width="50" height="50">
                    <circle cx="25" cy="25" r="15" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round"/>
                    <line x1="13" y1="13" x2="37" y2="37" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round"/>
                  </svg>
                </div>
                <span className="game-card__corner game-card__corner--br">⊘</span>
              </div>
              {/* Carta Wild — Logo del juego (CENTRAL, más grande) */}
              <div className="game-card game-card--wild hero-card-wild">
                <span className="game-card__corner game-card__corner--wild">★</span>
                <div className="game-card__face game-card__face--wild">
                  <img src="/logo-principal.svg" alt="" />
                </div>
                <span className="game-card__corner game-card__corner--br game-card__corner--wild">★</span>
              </div>
              {/* Carta azul — Reverse (flechas curvas cartoon) */}
              <div className="game-card game-card--blue hero-card-secondary">
                <span className="game-card__corner">⟲</span>
                <div className="game-card__face">
                  <svg viewBox="0 0 50 50" width="50" height="50">
                    <path d="M 12 25 A 13 13 0 0 1 34 15" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round"/>
                    <path d="M 32 8 L 37 16 L 28 18 Z" fill="currentColor"/>
                    <path d="M 38 25 A 13 13 0 0 1 16 35" fill="none" stroke="currentColor" strokeWidth="5.5" strokeLinecap="round"/>
                    <path d="M 18 42 L 13 34 L 22 32 Z" fill="currentColor"/>
                  </svg>
                </div>
                <span className="game-card__corner game-card__corner--br">⟲</span>
              </div>

              {/* Carta amarilla decorativa — Draw Two (fondo, semi-visible) */}
              <div className="game-card game-card--yellow hero-card-bg">
                <span className="game-card__corner">+2</span>
                <div className="game-card__face game-card__face-bg">+2</div>
                <span className="game-card__corner game-card__corner--br">+2</span>
              </div>

              {/* Pieza de ajedrez decorativa flotante */}
              <div className="hero-chess-piece hero-chess-knight">♞</div>
              <div className="hero-chess-piece hero-chess-king">♚</div>
            </div>

            {/* Líneas de conexión entre cartas */}
            <svg className="hero-connections" viewBox="0 0 400 500" fill="none">
              <line x1="120" y1="80" x2="200" y2="220" stroke="rgba(254,217,6,0.2)" strokeWidth="2" strokeDasharray="4 4"/>
              <line x1="280" y1="350" x2="200" y2="220" stroke="rgba(254,217,6,0.2)" strokeWidth="2" strokeDasharray="4 4"/>
              <line x1="120" y1="80" x2="280" y2="350" stroke="rgba(254,217,6,0.1)" strokeWidth="1" strokeDasharray="2 6"/>
            </svg>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="features-section">
        <h2 className="section-title">{t('landing:features.title')}</h2>
        <div className="features-grid">
          <div className="feature-card">
            <div className="feature-icon"><svg width="48" height="48" viewBox="0 0 48 48" fill="none"><circle cx="24" cy="14" r="8" fill="currentColor" stroke="#1B1830" strokeWidth="4"/><path d="M16 26 C16 22 20 20 24 20 C28 20 32 22 32 26 L34 38 C34 40 32 42 28 42 L20 42 C16 42 14 40 14 38 Z" fill="currentColor" stroke="#1B1830" strokeWidth="4" strokeLinejoin="round"/></svg></div>
            <h3>{t('landing:features.chess.title')}</h3>
            <p>
              {t('landing:features.chess.desc')}
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon"><svg width="48" height="48" viewBox="0 0 48 48" fill="none"><rect x="10" y="4" width="28" height="40" rx="4" fill="currentColor" stroke="#1B1830" strokeWidth="4"/><text x="24" y="30" textAnchor="middle" fill="#1B1830" fontSize="20" fontWeight="bold">W</text></svg></div>
            <h3>{t('landing:features.cards.title')}</h3>
            <p>
              {t('landing:features.cards.desc')}
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon"><Crown size={48} weight="fill" /></div>
            <h3>{t('landing:features.king.title')}</h3>
            <p>
              {t('landing:features.king.desc')}
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon"><ArrowCounterClockwise size={48} weight="fill" /></div>
            <h3>{t('landing:features.reverse.title')}</h3>
            <p>
              {t('landing:features.reverse.desc')}
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon"><Lightning size={48} weight="fill" /></div>
            <h3>{t('landing:features.fast.title')}</h3>
            <p>
              {t('landing:features.fast.desc')}
            </p>
          </div>

          <div className="feature-card">
            <div className="feature-icon"><Trophy size={48} weight="fill" /></div>
            <h3>{t('landing:features.elo.title')}</h3>
            <p>
              {t('landing:features.elo.desc')}
            </p>
          </div>
        </div>
      </section>

      {/* Badges Section */}
      <section className="badges-section">
        <h2 className="section-title">{t('landing:badges.title')}</h2>
        <p className="section-subtitle">{t('landing:badges.subtitle')}</p>
        <div className="badges-grid">
          <div className="badge-card">
            <div className="badge-icon"><Crown size={40} weight="fill" /></div>
            <h3>{t('landing:badges.firstKing.name')}</h3>
            <p>{t('landing:badges.firstKing.desc')}</p>
          </div>
          <div className="badge-card">
            <div className="badge-icon"><ArrowCounterClockwise size={40} weight="fill" /></div>
            <h3>{t('landing:badges.reverseMaster.name')}</h3>
            <p>{t('landing:badges.reverseMaster.desc')}</p>
          </div>
          <div className="badge-card">
            <div className="badge-icon"><Lightning size={40} weight="fill" /></div>
            <h3>{t('landing:badges.unstreak.name')}</h3>
            <p>{t('landing:badges.unstreak.desc')}</p>
          </div>
          <div className="badge-card">
            <div className="badge-icon"><Moon size={40} weight="fill" /></div>
            <h3>{t('landing:badges.nightStrategist.name')}</h3>
            <p>{t('landing:badges.nightStrategist.desc')}</p>
          </div>
        </div>
      </section>

      {/* Game Modes Section */}
      <section className="modes-section">
        <h2 className="section-title">{t('landing:modes.title')}</h2>
        <div className="modes-grid">
          <div className="mode-card">
            <h3>{t('landing:modes.private.title')}</h3>
            <p>{t('landing:modes.private.desc')}</p>
            <ul>
              <li>{t('landing:modes.private.list.0')}</li>
              <li>{t('landing:modes.private.list.1')}</li>
              <li>{t('landing:modes.private.list.2')}</li>
            </ul>
          </div>

          <div className="mode-card">
            <h3>{t('landing:modes.ranked.title')}</h3>
            <p>{t('landing:modes.ranked.desc')}</p>
            <ul>
              <li>{t('landing:modes.ranked.list.0')}</li>
              <li>{t('landing:modes.ranked.list.1')}</li>
              <li>{t('landing:modes.ranked.list.2')}</li>
            </ul>
          </div>

          <div className="mode-card">
            <h3>{t('landing:modes.ai.title')}</h3>
            <p>{t('landing:modes.ai.desc')}</p>
            <ul>
              <li>{t('landing:modes.ai.list.0')}</li>
              <li>{t('landing:modes.ai.list.1')}</li>
              <li>{t('landing:modes.ai.list.2')}</li>
            </ul>
          </div>
        </div>
      </section>

      {/* How to Play Section */}
      <section className="howto-section">
        <h2 className="section-title">{t('landing:howto.title')}</h2>
        <div className="howto-steps">
          <div className="step">
            <div className="step-number">1</div>
            <div className="step-content">
              <h3>{t('landing:howto.step1.title')}</h3>
              <p>{t('landing:howto.step1.desc')}</p>
            </div>
          </div>

          <div className="step">
            <div className="step-number">2</div>
            <div className="step-content">
              <h3>{t('landing:howto.step2.title')}</h3>
              <p>{t('landing:howto.step2.desc')}</p>
            </div>
          </div>

          <div className="step">
            <div className="step-number">3</div>
            <div className="step-content">
              <h3>{t('landing:howto.step3.title')}</h3>
              <p>{t('landing:howto.step3.desc')}</p>
            </div>
          </div>

          <div className="step">
            <div className="step-number">4</div>
            <div className="step-content">
              <h3>{t('landing:howto.step4.title')}</h3>
              <p>{t('landing:howto.step4.desc')}</p>
            </div>
          </div>
        </div>

        <div className="howto-cta">
          <Link to="/rules" className="btn-blue">
            {t('landing:howto.fullRules')}
          </Link>
        </div>
      </section>

      {/* CTA Section */}
      <section className="cta-section">
        <h2>{t('landing:cta.title')}</h2>
        <p>{t('landing:cta.subtitle')}</p>
        {isAuthenticated ? (
          <Link to="/dashboard" className="btn-red btn-large">
            {t('landing:cta.dashboard')}
          </Link>
        ) : (
          <Link to="/register" className="btn-red btn-large">
            {t('landing:cta.createAccount')}
          </Link>
        )}
      </section>
    </div>

    <LanguageToggle />
  </>
  );
};
