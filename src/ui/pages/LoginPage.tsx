import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { UserCircle, LockSimple, Warning } from '@phosphor-icons/react';
import { useAuth } from '../../contexts/AuthContext';
import { soundManager } from '../../services/soundManager';
import { useAuthForm } from '../../hooks/useAuthForm';
import { loginSchema } from '../../utils/validation';
import { AuthField } from '../components/AuthField';
import { AuthTabs } from '../components/AuthTabs';

interface LoginValues {
  identifier: string;
  password: string;
  [key: string]: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [touched, setTouched] = useState<{ identifier?: boolean }>({});

  const { values, globalError, loading, setValue, handleSubmit } = useAuthForm<LoginValues>({ identifier: '', password: '' });

  useEffect(() => {
    soundManager.init();
  }, []);

  // Si ya está autenticado, redirigir al dashboard
  useEffect(() => {
    if (isAuthenticated) {
      const from = (location.state as any)?.from?.pathname || '/dashboard';
      navigate(from, { replace: true });
    }
  }, [isAuthenticated, navigate, location]);

  // Si contiene "@" se trata como email y se valida su forma; si no, es un nombre de usuario.
  const identifier = values.identifier.trim();
  const looksLikeEmail = identifier.includes('@');
  const identifierOk = identifier.length > 0 && (!looksLikeEmail || EMAIL_RE.test(identifier));
  const identifierError = touched.identifier && identifier && !identifierOk ? t('auth:fields.emailInvalid') : null;
  const canSubmit = identifierOk && values.password.length > 0 && !loading;

  const validate = (): string | null => {
    const validation = loginSchema.safeParse({ ...values, identifier });
    return validation.success ? null : validation.error.issues[0].message;
  };

  const onSubmit = async () => {
    await login(identifier, values.password);
    const from = (location.state as any)?.from?.pathname || '/dashboard';
    navigate(from, { replace: true });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ identifier: true });
    await handleSubmit(validate, onSubmit);
  };

  return (
    <>
      <AuthTabs />
      <h1 className="auth-title">{t('auth:login.title')}</h1>
      <p className="auth-subtitle">{t('auth:login.subtitle')}</p>

      {globalError && (
        <div className="auth-error" role="alert" key={globalError}>
          <Warning size={20} weight="fill" className="error-icon" />
          <span>{globalError}</span>
        </div>
      )}

      <form onSubmit={handleFormSubmit} className="auth-form" noValidate>
        <AuthField
          id="identifier"
          type="text"
          label={t('auth:login.identifier')}
          icon={<UserCircle size={20} weight="bold" />}
          value={values.identifier}
          onChange={(v) => setValue('identifier', v)}
          onBlur={() => setTouched((s) => ({ ...s, identifier: true }))}
          placeholder={t('auth:login.identifierPlaceholder')}
          autoComplete="username"
          disabled={loading}
          autoFocus
          error={identifierError}
        />

        <AuthField
          id="password"
          type="password"
          label={t('auth:login.password')}
          icon={<LockSimple size={20} weight="bold" />}
          value={values.password}
          onChange={(v) => setValue('password', v)}
          placeholder={t('auth:login.passwordPlaceholder')}
          autoComplete="current-password"
          disabled={loading}
          labelAction={
            <Link to="/forgot-password" className="af-label-link">
              {t('auth:login.forgotLink')}
            </Link>
          }
        />

        <button type="submit" className="btn-primary btn-full auth-submit" disabled={!canSubmit}>
          {loading && <span className="auth-spinner-sm" aria-hidden="true" />}
          {loading ? t('auth:login.loggingIn') : t('auth:login.loginButton')}
        </button>
      </form>

      <p className="auth-switch">
        {t('auth:login.noAccount')} <Link to="/register">{t('auth:login.registerLink')}</Link>
      </p>
    </>
  );
};
