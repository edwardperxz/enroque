import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { soundManager } from '../../services/soundManager';
import { Gear, Check } from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import BackButton from '../components/BackButton';
import api from '../../services/api';
import { DashboardStylePicker } from '../components/DashboardStylePicker';
import { readDashboardStyle, resolveDashboardStyle, type DashboardStyle } from './dashboard/dashboardStyle';
import { hasWebGL } from './dashboard/webgl';
import { useAudioPrefs } from '../components/MusicToggle';

interface Settings {
  soundEnabled: boolean;
  boardFlip: boolean;
  showCoordinates: boolean;
  highlightLastMove: boolean;
  language: string;
  theme: 'dark' | 'light';
  allowFriendRequests: boolean;
  /** Estilo del dashboard; solo se cambia desde esta página. */
  dashboardStyle?: DashboardStyle;
}

const DEFAULT_SETTINGS: Settings = {
  soundEnabled: true,
  boardFlip: true,
  showCoordinates: false,
  highlightLastMove: true,
  language: 'es',
  theme: 'dark',
  allowFriendRequests: true,
};

const loadSettings = (): Settings => {
  try {
    const stored = localStorage.getItem('enroque-settings');
    if (stored) return { ...DEFAULT_SETTINGS, ...JSON.parse(stored) };
  } catch { /* ignore */ }
  return { ...DEFAULT_SETTINGS };
};

const saveSettings = (s: Settings) => {
  localStorage.setItem('enroque-settings', JSON.stringify(s));
};

/** Apply theme to document */
const applyTheme = (theme: 'dark' | 'light') => {
  if (theme === 'light') {
    document.body.classList.add('theme-light');
    document.body.classList.remove('theme-dark');
  } else {
    document.body.classList.add('theme-dark');
    document.body.classList.remove('theme-light');
  }
};

export const SettingsPage: React.FC = () => {
  const { t } = useTranslation();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [saved, setSaved] = useState(false);
  const webgl = useMemo(() => hasWebGL(), []);
  const audioPrefs = useAudioPrefs();
  // Estilo efectivo (si nunca se eligió, muestra el que el dashboard usa por defecto)
  const dashboardStyle = settings.dashboardStyle ?? resolveDashboardStyle(readDashboardStyle(), webgl);

  useEffect(() => {
    soundManager.init();
    const loaded = loadSettings();
    setSettings(loaded);
    applyTheme(loaded.theme);

    // Cargar configuración de solicitudes de amistad desde el backend
    loadFriendSettings();
  }, []);

  const loadFriendSettings = async () => {
    try {
      const response = await api.get('/friends/settings');
      const { allowFriendRequests } = response.data;
      setSettings(prev => ({ ...prev, allowFriendRequests }));
    } catch (error) {
      console.error('Error loading friend settings:', error);
    }
  };

  const update = (key: keyof Settings, value: boolean | string) => {
    if (key === 'dashboardStyle') soundManager.play('button-click');
    const next = { ...settings, [key]: value };
    setSettings(next);
    saveSettings(next);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);

    // Si es allowFriendRequests, guardar en el backend
    if (key === 'allowFriendRequests' && typeof value === 'boolean') {
      saveFriendSettings(value);
    }
  };

  const saveFriendSettings = async (allowFriendRequests: boolean) => {
    try {
      await api.put('/friends/settings', { allowFriendRequests });
    } catch (error) {
      console.error('Error saving friend settings:', error);
    }
  };

  const Toggle: React.FC<{ checked: boolean; onChange: (v: boolean) => void; label: string; desc: string }> = ({
    checked, onChange, label, desc
  }) => (
    <div className="settings-row">
      <div className="settings-row-info">
        <span className="settings-row-label">{label}</span>
        <span className="settings-row-desc">{desc}</span>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        className={`settings-toggle ${checked ? 'on' : 'off'}`}
        onClick={() => onChange(!checked)}
      >
        <span className="settings-toggle-knob" />
      </button>
    </div>
  );

  return (
    <div className="settings-page">
      <div className="settings-container">
        <BackButton />

        <PageHeader icon={Gear} color="wild" kicker={t('common:pageKicker.settings')} title={t('settings:title')} subtitle={t('settings:subtitle')} />

        {saved && <div className="settings-saved"><Check size={16} weight="bold" /> {t('common:saved')}</div>}

        <div className="settings-group">
          <h2 className="settings-group-title">{t('settings:sections.appearance')}</h2>
          <div className="settings-row settings-row--stacked">
            <div className="settings-row-info">
              <span className="settings-row-label">{t('settings:dashboardStyle.label')}</span>
              <span className="settings-row-desc">{t('settings:dashboardStyle.desc')}</span>
            </div>
          </div>
          <DashboardStylePicker
            value={dashboardStyle}
            webgl={webgl}
            onChange={(style) => update('dashboardStyle', style)}
          />
        </div>

        <div className="settings-group">
          <h2 className="settings-group-title">{t('settings:sections.sound')}</h2>
          <Toggle
            checked={!audioPrefs.musicMuted}
            onChange={v => soundManager.setMusicMuted(!v)}
            label={t('settings:toggles.music')}
            desc={t('settings:desc.music')}
          />
          <Toggle
            checked={!audioPrefs.sfxMuted}
            onChange={v => { soundManager.setSfxMuted(!v); if (v) soundManager.play('button-click'); }}
            label={t('settings:toggles.soundEffects')}
            desc={t('settings:desc.soundEffects')}
          />
        </div>

        <div className="settings-group">
          <h2 className="settings-group-title">{t('settings:sections.board')}</h2>
          <Toggle
            checked={settings.boardFlip}
            onChange={v => update('boardFlip', v)}
            label={t('settings:toggles.flipBoard')}
            desc={t('settings:desc.flipBoard')}
          />
          <Toggle
            checked={settings.showCoordinates}
            onChange={v => update('showCoordinates', v)}
            label={t('settings:toggles.showCoordinates')}
            desc={t('settings:desc.showCoordinates')}
          />
          <Toggle
            checked={settings.highlightLastMove}
            onChange={v => update('highlightLastMove', v)}
            label={t('settings:toggles.highlightLastMove')}
            desc={t('settings:desc.highlightLastMove')}
          />
        </div>

        <div className="settings-group">
          <h2 className="settings-group-title">{t('settings:sections.privacy')}</h2>
          <Toggle
            checked={settings.allowFriendRequests}
            onChange={v => update('allowFriendRequests', v)}
            label={t('settings:toggles.allowFriendRequests')}
            desc={t('settings:desc.allowFriendRequests')}
          />
        </div>

        <div className="settings-group">
          <h2 className="settings-group-title">{t('settings:sections.language')}</h2>
          <div className="settings-row">
            <div className="settings-row-info">
              <span className="settings-row-label">{t('settings:language.label')}</span>
            </div>
            <select
              value={settings.language}
              onChange={e => update('language', e.target.value)}
              className="settings-select"
            >
              <option value="es">{t('settings:language.spanish')}</option>
              <option value="en">{t('settings:language.english')}</option>
            </select>
          </div>
        </div>

        {/* Temporarily hidden - Light theme option
        <div className="settings-group">
          <h2 className="settings-group-title">{t('settings:sections.theme')}</h2>
          <Toggle
            checked={settings.theme === 'light'}
            onChange={(v) => {
              const newTheme: 'dark' | 'light' = v ? 'light' : 'dark';
              update('theme', newTheme);
              applyTheme(newTheme);
            }}
            label={t('settings:toggles.lightTheme')}
            desc={t('settings:desc.lightTheme')}
          />
        </div>
        */}

        <div className="settings-actions">
          <button
            onClick={() => {
              // Only clear settings, preserve auth tokens and game history
              const settings = DEFAULT_SETTINGS;
              localStorage.setItem('enroque-settings', JSON.stringify(settings));
              setSettings(settings);
              setSaved(true);
              setTimeout(() => setSaved(false), 1500);
            }}
            className="settings-reset-btn"
          >
            {t('settings:reset.button')}
          </button>
        </div>
      </div>
    </div>
  );
};
