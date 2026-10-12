/**
 * LanguageToggle — botón flotante para cambiar idioma.
 * Posición fija en la esquina inferior derecha.
 * Alterna entre inglés (en) y español (es) sin recargar la página.
 * Sigue los tokens de marca del brandbook (Cartoon Bold).
 */
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { soundManager } from '../../services/soundManager';
import { GlobeSimple } from '@phosphor-icons/react';

const LANG_LABELS: Record<string, string> = {
  en: 'ES', // Muestra el idioma ALTERNATIVO
  es: 'EN',
};

const LANG_ARIA: Record<string, string> = {
  en: 'Cambiar a español',
  es: 'Switch to English',
};

export const LanguageToggle: React.FC = () => {
  const { i18n } = useTranslation();
  const [currentLang, setCurrentLang] = useState(i18n.language);

  // Sincronizar cuando i18n cambia (por Settings u otro toggle)
  useEffect(() => {
    const handler = () => setCurrentLang(i18n.language);
    i18n.on('languageChanged', handler);
    return () => {
      i18n.off('languageChanged', handler);
    };
  }, [i18n]);

  const toggleLanguage = () => {
    const next = currentLang === 'en' ? 'es' : 'en';
    soundManager.play('button-click');
    i18n.changeLanguage(next);
    setCurrentLang(next);

    // Persistir preferencia
    try {
      const raw = localStorage.getItem('enroque-settings');
      const settings = raw ? JSON.parse(raw) : {};
      settings.language = next;
      localStorage.setItem('enroque-settings', JSON.stringify(settings));
    } catch {
      // Silenciar errores de localStorage
    }
  };

  return (
    <button
      className="lang-toggle"
      onClick={toggleLanguage}
      aria-label={LANG_ARIA[currentLang] ?? 'Change language'}
      title={LANG_ARIA[currentLang] ?? 'Change language'}
    >
      <span className="lang-toggle-icon">
        <GlobeSimple size={18} weight="fill" />
      </span>
      <span className="lang-toggle-label">{LANG_LABELS[currentLang] ?? 'EN'}</span>
    </button>
  );
};
