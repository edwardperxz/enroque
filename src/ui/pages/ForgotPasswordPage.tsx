import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle, EnvelopeSimple, Warning } from '@phosphor-icons/react';
import api from '../../services/api';
import { AuthField } from '../components/AuthField';

export const ForgotPasswordPage: React.FC = () => {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setLoading(true);
    setError(null);
    try {
      await api.post('/auth/forgot-password', { email: email.trim() });
      setSent(true);
    } catch (err: any) {
      setError(err?.response?.data?.error || t('auth:forgot.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <div className="auth-mini-card auth-mini-card--lg auth-mc--yellow" aria-hidden="true">
        <span className="auth-mini-oval">
          <EnvelopeSimple size={24} weight="fill" />
        </span>
      </div>
      <h1 className="auth-title">{t('auth:forgot.title')}</h1>
      <p className="auth-subtitle">{t('auth:forgot.subtitle')}</p>

      {sent ? (
        <div className="auth-success" role="status">
          <CheckCircle size={22} weight="fill" />
          <span>{t('auth:forgot.sent', { email: email.trim() })}</span>
        </div>
      ) : (
        <>
          {error && (
            <div className="auth-error" role="alert">
              <Warning size={20} weight="fill" className="error-icon" />
              <span>{error}</span>
            </div>
          )}
          <form onSubmit={onSubmit} className="auth-form" noValidate>
            <AuthField
              id="email"
              type="email"
              label={t('auth:login.email')}
              icon={<EnvelopeSimple size={20} weight="bold" />}
              value={email}
              onChange={setEmail}
              placeholder={t('auth:login.emailPlaceholder')}
              autoComplete="email"
              disabled={loading}
              autoFocus
            />
            <button type="submit" className="btn-primary btn-full auth-submit" disabled={loading || !valid}>
              {loading && <span className="auth-spinner-sm" aria-hidden="true" />}
              {loading ? t('auth:forgot.sending') : t('auth:forgot.button')}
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
