import React, { useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { soundManager } from '../../services/soundManager';
import { Warning } from '@phosphor-icons/react';
import { PasswordField } from '../components/PasswordField';
import { FormGroup } from '../components/FormGroup';
import { useAuthForm } from '../../hooks/useAuthForm';
import { registerSchema } from '../../utils/validation';

interface RegisterValues {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
  [key: string]: string;
}

export const RegisterPage: React.FC = () => {
  const { t } = useTranslation();
  const { register, isAuthenticated } = useAuth();
  const navigate = useNavigate();

  const {
    values,
    globalError,
    loading,
    setValue,
    handleSubmit,
    isValid,
  } = useAuthForm<RegisterValues>({
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
  });

  // Initialize sound manager
  useEffect(() => {
    soundManager.init();
  }, []);

  // Si ya está autenticado, redirigir al dashboard
  useEffect(() => {
    if (isAuthenticated) {
      navigate('/dashboard', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  const validate = (): string | null => {
    const validation = registerSchema.safeParse(values);
    if (!validation.success) {
      return validation.error.issues[0].message;
    }
    return null;
  };

  const onSubmit = async () => {
    await register(values.username, values.email, values.password);
    navigate('/dashboard', { replace: true });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSubmit(validate, onSubmit);
  };

  return (
    <>
      <h1 className="auth-title">{t('auth:register.title')}</h1>
      <p className="auth-subtitle">{t('auth:register.subtitle')}</p>

      {globalError && (
        <div className="auth-error" role="alert">
          <Warning size={20} weight="fill" className="error-icon" />
          <span>{globalError}</span>
        </div>
      )}

      <form onSubmit={handleFormSubmit} className="auth-form" noValidate>
        <FormGroup
          label={t('auth:register.username')}
          htmlFor="username"
          hint={t('auth:register.usernameHint')}
        >
          <input
            id="username"
            type="text"
            value={values.username}
            onChange={(e) => setValue('username', e.target.value)}
            placeholder={t('auth:register.usernamePlaceholder')}
            required
            disabled={loading}
            autoComplete="username"
            minLength={3}
            maxLength={20}
            aria-describedby="username-hint"
          />
        </FormGroup>

        <FormGroup
          label={t('auth:register.email')}
          htmlFor="email"
        >
          <input
            id="email"
            type="email"
            value={values.email}
            onChange={(e) => setValue('email', e.target.value)}
            placeholder={t('auth:register.emailPlaceholder')}
            required
            disabled={loading}
            autoComplete="email"
          />
        </FormGroup>

        <FormGroup
          label={t('auth:register.password')}
          htmlFor="password"
        >
          <PasswordField
            id="password"
            value={values.password}
            onChange={(value) => setValue('password', value)}
            placeholder={t('auth:register.passwordPlaceholder')}
            required
            disabled={loading}
            autoComplete="new-password"
            minLength={6}
          />
        </FormGroup>

        <FormGroup
          label={t('auth:register.confirmPassword')}
          htmlFor="confirmPassword"
        >
          <PasswordField
            id="confirmPassword"
            value={values.confirmPassword}
            onChange={(value) => setValue('confirmPassword', value)}
            placeholder={t('auth:register.confirmPasswordPlaceholder')}
            required
            disabled={loading}
            autoComplete="new-password"
          />
        </FormGroup>

        <button
          type="submit"
          className="btn-primary btn-full"
          disabled={loading || !isValid()}
        >
          {loading ? t('auth:register.registering') : t('auth:register.registerButton')}
        </button>
      </form>

      <p className="auth-switch">
        {t('auth:register.hasAccount')} <Link to="/login">{t('auth:register.loginLink')}</Link>
      </p>
    </>
  );
};
