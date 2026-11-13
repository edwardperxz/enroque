import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle, Key, LockSimple, ShieldCheck, Warning } from '@phosphor-icons/react';
import api from '../../services/api';
import { AuthField } from '../components/AuthField';
import { PasswordStrength } from '../components/PasswordStrength';

const MIN_LENGTH = 6;

/** Lee el token de la URL una sola vez y lo quita de la barra de direcciones. */
const takeToken = (): string => {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') || '';
  if (token) window.history.replaceState(null, '', window.location.pathname);
  return token;
};

export const ResetPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [token] = useState(takeToken);
  const [status, setStatus] = useState<'checking' | 'valid' | 'invalid' | 'done'>(token ? 'checking' : 'invalid');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    api
      .get('/auth/reset-password/check', { params: { token } })
      .then((r) => setStatus(r.data?.valid ? 'valid' : 'invalid'))
      .catch(() => setStatus('valid')); // si falla la comprobación, el envío dirá si vale
  }, [token]);

  const tooShort = password.length > 0 && password.length < MIN_LENGTH;
  const mismatch = confirm.length > 0 && password !== confirm;
  const canSubmit = password.length >= MIN_LENGTH && password === confirm && !loading;

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setLoading(true);
    setError(null);
    try {
      await api.post('/auth/reset-password', { token, password });
      setStatus('done');
    } catch (err: any) {
      const msg = err?.response?.data?.error;
      if (err?.response?.status === 400 && /enlace/i.test(msg || '')) setStatus('invalid');
      else setError(msg || t('auth:reset.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div className="auth-mini-card auth-mini-card--lg auth-mc--blue" aria-hidden="true">
        <span className="auth-mini-oval">
          <Key size={24} weight="fill" />
        </span>
      </div>
      <h1 className="auth-title">{t('auth:reset.title')}</h1>

      {status === 'checking' && <p className="auth-subtitle">{t('auth:reset.checking')}</p>}

      {status === 'invalid' && (
        <>
          <div className="auth-error" role="alert">
            <Warning size={20} weight="fill" className="error-icon" />
            <span>{t('auth:reset.invalid')}</span>
          </div>
          <Link to="/forgot-password" className="btn-primary btn-full auth-link-btn">
            {t('auth:reset.requestNew')}
          </Link>
        </>
      )}

      {status === 'done' && (
        <>
          <div className="auth-success" role="status">
            <CheckCircle size={22} weight="fill" />
            <span>{t('auth:reset.done')}</span>
          </div>
          <button type="button" className="btn-primary btn-full" onClick={() => navigate('/login')}>
            {t('auth:reset.goToLogin')}
          </button>
        </>
      )}

      {status === 'valid' && (
        <>
          <p className="auth-subtitle">{t('auth:reset.subtitle')}</p>
          {error && (
            <div className="auth-error" role="alert">
              <Warning size={20} weight="fill" className="error-icon" />
              <span>{error}</span>
            </div>
          )}
          <form onSubmit={onSubmit} className="auth-form" noValidate>
            <AuthField
              id="password"
              type="password"
              label={t('auth:reset.newPassword')}
              icon={<LockSimple size={20} weight="bold" />}
              value={password}
              onChange={setPassword}
              placeholder={t('auth:register.passwordPlaceholder')}
              autoComplete="new-password"
              disabled={loading}
              autoFocus
              error={tooShort ? t('auth:register.error.passwordMin') : null}
            >
              <PasswordStrength password={password} />
            </AuthField>
            <AuthField
              id="confirm"
              type="password"
              label={t('auth:register.confirmPassword')}
              icon={<ShieldCheck size={20} weight="bold" />}
              value={confirm}
              onChange={setConfirm}
              placeholder={t('auth:register.confirmPasswordPlaceholder')}
              autoComplete="new-password"
              disabled={loading}
              error={mismatch ? t('auth:register.error.passwordsDontMatch') : null}
              okMessage={confirm && !mismatch && password.length >= MIN_LENGTH ? t('auth:fields.passwordsMatch') : null}
            />
            <button type="submit" className="btn-primary btn-full auth-submit" disabled={!canSubmit}>
              {loading && <span className="auth-spinner-sm" aria-hidden="true" />}
              {loading ? t('auth:reset.saving') : t('auth:reset.button')}
            </button>
          </form>
        </>
      )}

      <p className="auth-switch">
        <Link to="/login">{t('auth:forgot.backToLogin')}</Link>
      </p>
    </>
  );
};
