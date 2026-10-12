import React from 'react';
import { Outlet, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { LanguageToggle } from '../components/LanguageToggle';

/**
 * Layout para páginas de autenticación (Login, Register)
 * Diseño centrado con branding y navegación mejorada
 */
export const AuthLayout: React.FC = () => {
  const { t } = useTranslation(['auth', 'common']);
  return (
    <div className="auth-layout">
      <div className="auth-background">
        <div className="auth-pattern" />
      </div>

      <div className="auth-container">
        <Link to="/" className="auth-logo" aria-label="Volver al inicio">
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
        </nav>
      </div>

      <LanguageToggle />
    </div>
  );
};
