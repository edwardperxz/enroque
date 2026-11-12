import React from 'react';
import { useTranslation } from 'react-i18next';
import { Check } from '@phosphor-icons/react';
import { DASHBOARD_STYLES, STYLE_NEEDS_WEBGL, type DashboardStyle } from '../pages/dashboard/dashboardStyle';
import './DashboardStylePicker.css';

/** Miniatura ilustrativa de cada estilo (CSS puro, sin cargar three.js). */
const Preview: React.FC<{ style: DashboardStyle }> = ({ style }) => {
  if (style === 'knight') {
    return (
      <span className="dsp-preview dsp-preview--knight" aria-hidden="true">
        <span className="dsp-halo" />
        <img src="/logo-principal.svg" alt="" className="dsp-knight" />
      </span>
    );
  }
  if (style === 'board') {
    return (
      <span className="dsp-preview dsp-preview--board" aria-hidden="true">
        <span className="dsp-board">
          {Array.from({ length: 16 }, (_, i) => <span key={i} className={`dsp-sq ${(i + Math.floor(i / 4)) % 2 ? 'dark' : ''}`} />)}
        </span>
        <span className="dsp-mini-card red" style={{ left: '30%', top: '30%' }} />
        <span className="dsp-mini-card blue" style={{ left: '62%', top: '48%' }} />
        <span className="dsp-mini-card green" style={{ left: '44%', top: '62%' }} />
      </span>
    );
  }
  return (
    <span className="dsp-preview dsp-preview--hand" aria-hidden="true">
      {['red', 'blue', 'green', 'wild'].map((c, i) => (
        <span key={c} className={`dsp-hand-card ${c}`} style={{ '--o': i - 1.5 } as React.CSSProperties} />
      ))}
    </span>
  );
};

interface Props {
  value: DashboardStyle;
  onChange: (style: DashboardStyle) => void;
  webgl: boolean;
}

export const DashboardStylePicker: React.FC<Props> = ({ value, onChange, webgl }) => {
  const { t } = useTranslation();
  return (
    <div className="dsp" role="radiogroup" aria-label={t('settings:dashboardStyle.label')}>
      {DASHBOARD_STYLES.map((style) => {
        const disabled = STYLE_NEEDS_WEBGL[style] && !webgl;
        const active = value === style;
        return (
          <button
            key={style}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            className={`dsp-option ${active ? 'is-active' : ''}`}
            onClick={() => onChange(style)}
          >
            <Preview style={style} />
            <span className="dsp-name">
              {t(`settings:dashboardStyle.options.${style}.name`)}
              {active && <span className="dsp-badge"><Check size={12} weight="bold" /> {t('settings:dashboardStyle.active')}</span>}
            </span>
            <span className="dsp-desc">
              {disabled ? t('settings:dashboardStyle.noWebgl') : t(`settings:dashboardStyle.options.${style}.desc`)}
            </span>
          </button>
        );
      })}
    </div>
  );
};
