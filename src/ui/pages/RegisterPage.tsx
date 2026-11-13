import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { EnvelopeSimple, LockSimple, User, ShieldCheck, Warning } from '@phosphor-icons/react';
import { useAuth } from '../../contexts/AuthContext';
import { soundManager } from '../../services/soundManager';
import api from '../../services/api';
import { useAuthForm } from '../../hooks/useAuthForm';
import { registerSchema } from '../../utils/validation';
import { AuthField, FieldStatus } from '../components/AuthField';
import { AuthTabs } from '../components/AuthTabs';
import { PasswordStrength } from '../components/PasswordStrength';

interface RegisterValues {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
  [key: string]: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9_]+$/;
type Availability = 'idle' | 'checking' | 'available' | 'taken';

export const RegisterPage: React.FC = () => {
  const { t } = useTranslation();
  const { register, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [availability, setAvailability] = useState<Availability>('idle');

  const { values, globalError, loading, setValue, handleSubmit } = useAuthForm<RegisterValues>({
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
  });

  useEffect(() => {
    soundManager.init();
  }, []);

  useEffect(() => {
    if (isAuthenticated) navigate('/dashboard', { replace: true });
  }, [isAuthenticated, navigate]);

  // ---- Validación por campo ----
  const username = values.username.trim();
  const usernameFormatError = !username
    ? null
    : username.length < 3
      ? t('auth:register.error.usernameMin')
      : !USERNAME_RE.test(username)
        ? t('auth:register.error.usernamePattern')
        : null;

  // Comprobación en vivo de que el nombre está libre (sin distinguir mayúsculas)
  useEffect(() => {
    if (!username || usernameFormatError) {
      setAvailability('idle');
      return;
    }
    setAvailability('checking');
    const timer = setTimeout(async () => {
      try {
        const r = await api.get('/auth/username-available', { params: { username } });
        setAvailability(r.data?.available ? 'available' : 'taken');
      } catch {
        setAvailability('idle'); // si falla, lo dirá el servidor al registrar
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [username, usernameFormatError]);

  const usernameError = usernameFormatError && (touched.username || username.length >= 3)
    ? usernameFormatError
    : availability === 'taken'
      ? t('auth:register.error.usernameTaken')
      : null;
  const usernameStatus: FieldStatus =
    usernameError ? 'error' : availability === 'checking' ? 'checking' : availability === 'available' ? 'ok' : null;

  const emailOk = EMAIL_RE.test(values.email.trim());
  const emailError = touched.email && values.email && !emailOk ? t('auth:fields.emailInvalid') : null;

  const passwordError =
    touched.password && values.password && values.password.length < 6 ? t('auth:register.error.passwordMin') : null;
  const confirmError =
    values.confirmPassword && values.password !== values.confirmPassword
      ? t('auth:register.error.passwordsDontMatch')
      : null;
  const confirmOk = !!values.confirmPassword && values.password === values.confirmPassword && values.password.length >= 6;

  const canSubmit =
    !loading &&
    !usernameFormatError &&
    username.length >= 3 &&
    availability !== 'taken' &&
    emailOk &&
    values.password.length >= 6 &&
    confirmOk;

  const validate = (): string | null => {
    const validation = registerSchema.safeParse({ ...values, username, email: values.email.trim() });
    return validation.success ? null : validation.error.issues[0].message;
  };

  const onSubmit = async () => {
    await register(username, values.email.trim(), values.password);
    navigate('/dashboard', { replace: true });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ username: true, email: true, password: true });
    await handleSubmit(validate, onSubmit);
  };

  const touch = (field: string) => () => setTouched((s) => ({ ...s, [field]: true }));

  return (
    <>
      <AuthTabs />
      <h1 className="auth-title">{t('auth:register.title')}</h1>
      <p className="auth-subtitle">{t('auth:register.subtitle')}</p>

      {globalError && (
        <div className="auth-error" role="alert" key={globalError}>
          <Warning size={20} weight="fill" className="error-icon" />
          <span>{globalError}</span>
        </div>
      )}

      <form onSubmit={handleFormSubmit} className="auth-form" noValidate>
        <AuthField
          id="username"
          label={t('auth:register.username')}
          icon={<User size={20} weight="bold" />}
          value={values.username}
          onChange={(v) => setValue('username', v)}
          onBlur={touch('username')}
          placeholder={t('auth:register.usernamePlaceholder')}
          autoComplete="username"
          disabled={loading}
          maxLength={20}
          autoFocus
          status={usernameStatus}
          error={usernameError}
          okMessage={availability === 'available' ? t('auth:fields.usernameAvailable') : null}
          hint={availability === 'checking' ? t('auth:fields.checking') : t('auth:register.usernameHint')}
          labelAction={<span className="af-counter">{values.username.length}/20</span>}
        />

        <AuthField
          id="email"
          type="email"
          label={t('auth:register.email')}
          icon={<EnvelopeSimple size={20} weight="bold" />}
          value={values.email}
          onChange={(v) => setValue('email', v)}
          onBlur={touch('email')}
          placeholder={t('auth:register.emailPlaceholder')}
          autoComplete="email"
          disabled={loading}
          error={emailError}
          status={touched.email && emailOk ? 'ok' : null}
        />

        <AuthField
          id="password"
          type="password"
          label={t('auth:register.password')}
          icon={<LockSimple size={20} weight="bold" />}
          value={values.password}
          onChange={(v) => setValue('password', v)}
          onBlur={touch('password')}
          placeholder={t('auth:register.passwordPlaceholder')}
          autoComplete="new-password"
          disabled={loading}
          error={passwordError}
        >
          <PasswordStrength password={values.password} />
        </AuthField>

        <AuthField
          id="confirmPassword"
          type="password"
          label={t('auth:register.confirmPassword')}
          icon={<ShieldCheck size={20} weight="bold" />}
          value={values.confirmPassword}
          onChange={(v) => setValue('confirmPassword', v)}
          placeholder={t('auth:register.confirmPasswordPlaceholder')}
          autoComplete="new-password"
          disabled={loading}
          error={confirmError}
          okMessage={confirmOk ? t('auth:fields.passwordsMatch') : null}
        />

        <button type="submit" className="btn-primary btn-full auth-submit" disabled={!canSubmit}>
          {loading && <span className="auth-spinner-sm" aria-hidden="true" />}
          {loading ? t('auth:register.registering') : t('auth:register.registerButton')}
        </button>
      </form>

      <p className="auth-switch">
        {t('auth:register.hasAccount')} <Link to="/login">{t('auth:register.loginLink')}</Link>
      </p>
    </>
  );
};
