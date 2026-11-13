import React from 'react';
import { Outlet, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Lightning, Robot, Trophy } from '@phosphor-icons/react';
import { LanguageToggle } from '../components/LanguageToggle';
import { FloatingCardsBg } from '../components/FloatingCardsBg';

/**
 * Layout de las páginas de acceso (login, registro, recuperar contraseña).
 * En escritorio: presentación del juego a la izquierda y formulario a la derecha.
 */
export const AuthLayout: React.FC = () => {
  const { t } = useTranslation(['auth', 'common']);
  const features = [
    { key: 'online', icon: <Lightning size={22} weight="fill" />, color: 'red' },
    { key: 'ai', icon: <Robot size={22} weight="fill" />, color: 'blue' },
    { key: 'ranked', icon: <Trophy size={22} weight="fill" />, color: 'green' },
  ];

  return (
    <div className="auth-layout">
      <FloatingCardsBg />
      <div className="auth-background">
        <div className="auth-pattern" />
      </div>

      <div className="auth-shell">
        <aside className="auth-showcase" aria-label="ENROQUE">
          <Link to="/" className="auth-logo" aria-label={t('common:navigation.home')}>
            <img src="/wordmark.svg" alt="ENROQUE" className="auth-wordmark" />
          </Link>
          <h2 className="auth-tagline">{t('auth:layout.tagline')}</h2>
          <p className="auth-pitch">{t('auth:layout.pitch')}</p>

          <ul className="auth-features">
            {features.map((f) => (
              <li key={f.key} className="auth-feature">
                <span className={`auth-feature-chip auth-chip--${f.color}`} aria-hidden="true">
                  {f.icon}
                </span>
                <span>
                  <b>{t(`auth:layout.features.${f.key}.title`)}</b>
                  <small>{t(`auth:layout.features.${f.key}.text`)}</small>
                </span>
              </li>
            ))}
          </ul>

          <div className="auth-fan" aria-hidden="true">
            <span className="auth-fan-card auth-chip--blue">3</span>
            <span className="auth-fan-card auth-chip--wild">★</span>
            <span className="auth-fan-card auth-chip--red">5</span>
            <span className="auth-fan-card auth-chip--yellow">+2</span>
          </div>
        </aside>

        <main className="auth-main">
          <Link to="/" className="auth-logo auth-logo--compact" aria-label={t('common:navigation.home')}>
            <img src="/wordmark.svg" alt="ENROQUE" className="auth-wordmark" />
          </Link>

          <div className="auth-card">
            <Outlet />
          </div>

          <nav className="auth-footer-nav">
            <Link to="/rules" className="auth-footer-link">
              {t('auth:layout.readRules')}
            </Link>
            <span className="auth-footer-divider">•</span>
            <Link to="/about" className="auth-footer-link">
              {t('common:navigation.about')}
            </Link>
            <span className="auth-footer-divider">•</span>
            <LanguageToggle />
          </nav>
        </main>
      </div>
    </div>
  );
};
