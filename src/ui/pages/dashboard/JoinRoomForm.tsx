import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';

export const JoinRoomForm: React.FC<{ autoFocus?: boolean }> = ({ autoFocus }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = code.trim();
    if (!clean) {
      setError(t('dashboard:error.enterCode'));
      return;
    }
    if (!/^\d{3}$/.test(clean)) {
      setError(t('dashboard:error.invalidCode'));
      return;
    }
    navigate(`/rooms/${clean}/waiting`);
  };

  return (
    <form className="dsh-join" onSubmit={submit} onClick={(e) => e.stopPropagation()}>
      <label className="visually-hidden" htmlFor="dsh-join-code">{t('dashboard:join.label')}</label>
      <input
        id="dsh-join-code"
        className="dsh-join-input"
        value={code}
        onChange={(e) => { setCode(e.target.value.replace(/\D/g, '')); setError(''); }}
        placeholder={t('dashboard:join.placeholder')}
        maxLength={3}
        inputMode="numeric"
        pattern="[0-9]*"
        autoFocus={autoFocus}
        autoComplete="off"
        aria-invalid={!!error}
        aria-describedby={error ? 'dsh-join-error' : undefined}
      />
      <button type="submit" className="dsh-btn dsh-btn--green" disabled={code.length !== 3}>
        {t('dashboard:join.cta')}
      </button>
      {error && <span id="dsh-join-error" className="dsh-join-error" role="alert">{error}</span>}
    </form>
  );
};
