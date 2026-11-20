import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Robot, ArrowRight } from '@phosphor-icons/react';

const DISMISS_KEY = 'enroque-firstrun-dismissed';

export const isFirstRunDismissed = (): boolean => {
  try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
};

export const dismissFirstRun = (): void => {
  try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* sin almacenamiento */ }
};

/** Tarjeta "Empieza aquí": lleva a jugar contra la IA con el tutorial. */
export const FirstRunCard: React.FC<{ onDismiss: () => void }> = ({ onDismiss }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <section className="dsh-firstrun" aria-label={t('dashboard:firstRun.title')}>
      <Robot size={36} weight="fill" className="dsh-firstrun-icon" />
      <div className="dsh-firstrun-text">
        <h2 className="dsh-firstrun-title">{t('dashboard:firstRun.title')}</h2>
        <p>{t('dashboard:firstRun.desc')}</p>
      </div>
      <div className="dsh-firstrun-actions">
        <button type="button" className="dsh-btn dsh-btn--wild dsh-btn--xl"
          onClick={() => navigate('/play-ai', { state: { tutorial: true } })}>
          {t('dashboard:firstRun.cta')} <ArrowRight size={18} weight="bold" />
        </button>
        <button type="button" className="dsh-btn dsh-btn--ghost" onClick={() => { dismissFirstRun(); onDismiss(); }}>
          {t('dashboard:firstRun.dismiss')}
        </button>
      </div>
    </section>
  );
};
