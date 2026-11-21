/**
 * Banda sonora: elige el tema según la pantalla y muestra el botón flotante
 * para quitar o poner la música, siempre visible fuera de la partida (en la
 * partida, el control vive en el hueco del botón de sonido de siempre).
 */
import React, { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react';
import { soundManager } from '../../services/soundManager';
import { music, trackForPath } from '../../services/audio/music';
import './music-toggle.css';

/** Nota musical; tachada cuando la música está apagada. */
export const MusicIcon: React.FC<{ off?: boolean; size?: number }> = ({ off, size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9 18V5l11-2v13" />
    <circle cx="6" cy="18" r="3" fill="currentColor" />
    <circle cx="17" cy="16" r="3" fill="currentColor" />
    {off && <line x1="3" y1="3" x2="21" y2="21" strokeWidth="2.6" />}
  </svg>
);

/** Estado de las preferencias de audio, al día con cualquier cambio. */
export const useAudioPrefs = () => {
  const [prefs, setPrefs] = useState(() => soundManager.getPrefs());
  useEffect(() => soundManager.subscribe(setPrefs), []);
  return prefs;
};

export const Soundtrack: React.FC = () => {
  const { pathname } = useLocation();
  const { t } = useTranslation('common');
  const { musicMuted, sfxMuted } = useAudioPrefs();
  const inGame = pathname.startsWith('/game/');

  useEffect(() => {
    music.setTrack(trackForPath(pathname));
  }, [pathname]);

  if (inGame) return null;

  // Un toque silencia todo (música y efectos); otro lo vuelve a activar.
  const allMuted = musicMuted && sfxMuted;
  const label = allMuted ? t('music.unmute') : t('music.mute');
  return (
    <button
      type="button"
      className={`music-toggle${allMuted ? ' is-off' : ''}`}
      onClick={() => {
        soundManager.setMuted(!allMuted);
        if (allMuted) soundManager.play('button-click');
      }}
      aria-pressed={allMuted}
      aria-label={label}
      title={label}
    >
      {allMuted
        ? <SpeakerSlash size={24} weight="bold" aria-hidden="true" />
        : <SpeakerHigh size={24} weight="bold" aria-hidden="true" />}
      {!musicMuted && (
        <span className="music-toggle-eq" aria-hidden="true">
          <i /><i /><i />
        </span>
      )}
    </button>
  );
};
