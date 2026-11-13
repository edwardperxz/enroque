import React from 'react';
import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

/** Pestañas Entrar / Crear cuenta en la cabecera de la tarjeta. */
export const AuthTabs: React.FC = () => {
  const { t } = useTranslation();
  return (
    <nav className="auth-tabs" aria-label={t('auth:tabs.label')}>
      <NavLink to="/login" replace className={({ isActive }) => `auth-tab ${isActive ? 'is-active' : ''}`}>
        {t('auth:tabs.login')}
      </NavLink>
      <NavLink to="/register" replace className={({ isActive }) => `auth-tab ${isActive ? 'is-active' : ''}`}>
        {t('auth:tabs.register')}
      </NavLink>
    </nav>
  );
};
