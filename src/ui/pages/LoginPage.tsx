import React, { useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { soundManager } from '../../services/soundManager';
import { Warning } from '@phosphor-icons/react';
import { PasswordField } from '../components/PasswordField';
import { FormGroup } from '../components/FormGroup';
import { useAuthForm } from '../../hooks/useAuthForm';
import { loginSchema } from '../../utils/validation';

interface LoginValues {
  email: string;
  password: string;
  [key: string]: string;
}

export const LoginPage: React.FC = () => {
  const { t } = useTranslation();
  const { login, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const {
    values,
    globalError,
    loading,
    setValue,
    handleSubmit,
    isValid,
  } = useAuthForm<LoginValues>({ email: '', password: '' });

  // Initialize sound manager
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

  const validate = (): string | null => {
    const validation = loginSchema.safeParse(values);
    if (!validation.success) {
      return validation.error.issues[0].message;
    }
    return null;
  };

  const onSubmit = async () => {
    await login(values.email, values.password);
    const from = (location.state as any)?.from?.pathname || '/dashboard';
    navigate(from, { replace: true });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSubmit(validate, onSubmit);
  };

  return (
    <>
      <h1 className="auth-title">{t('auth:login.title')}</h1>
      <p className="auth-subtitle">{t('auth:login.subtitle')}</p>

      {globalError && (
        <div className="auth-error" role="alert">
          <Warning size={20} weight="fill" className="error-icon" />
          <span>{globalError}</span>
        </div>
      )}

      <form onSubmit={handleFormSubmit} className="auth-form" noValidate>
        <FormGroup
          label={t('auth:login.email')}
          htmlFor="email"
        >
          <input
            id="email"
            type="email"
            value={values.email}
            onChange={(e) => setValue('email', e.target.value)}
            placeholder={t('auth:login.emailPlaceholder')}
            required
            disabled={loading}
            autoComplete="email"
            aria-describedby="email-hint"
          />
        </FormGroup>

        <FormGroup
          label={t('auth:login.password')}
          htmlFor="password"
        >
          <PasswordField
            id="password"
            value={values.password}
            onChange={(value) => setValue('password', value)}
            placeholder={t('auth:login.passwordPlaceholder')}
            required
            disabled={loading}
            autoComplete="current-password"
          />
        </FormGroup>

        <div className="auth-forgot">
          <Link to="/forgot-password">{t('auth:login.forgotLink')}</Link>
        </div>

        <button
          type="submit"
          className="btn-primary btn-full"
          disabled={loading || !isValid()}
        >
          {loading ? t('auth:login.loggingIn') : t('auth:login.loginButton')}
        </button>
      </form>

      <p className="auth-switch">
        {t('auth:login.noAccount')} <Link to="/register">{t('auth:login.registerLink')}</Link>
      </p>
    </>
  );
};
