/**
 * GuestEndModal — Fin de una partida de prueba sin cuenta (/probar).
 *
 * Enseña el resultado y, sobre todo, lo que se gana creando una cuenta.
 * El beneficio destacado depende de cómo terminó la partida:
 *   ganó → competir contra gente real · perdió → analizar la partida · tablas → retar a amigos.
 * Solo hay dos acciones: Crear cuenta (principal) y Revancha.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowCounterClockwise, ArrowRight, ChartLineUp, Robot, Trophy, UsersThree, type Icon,
} from '@phosphor-icons/react';
import './guestEnd.css';

export type GuestOutcome = 'win' | 'loss' | 'draw';

type BenefitKey = 'friends' | 'ranked' | 'ai' | 'analysis';

const BENEFITS: { key: BenefitKey; icon: Icon; color: string }[] = [
  { key: 'ranked', icon: Trophy, color: 'blue' },
  { key: 'analysis', icon: ChartLineUp, color: 'green' },
  { key: 'friends', icon: UsersThree, color: 'red' },
  { key: 'ai', icon: Robot, color: 'wild' },
];

const FEATURED: Record<GuestOutcome, BenefitKey> = { win: 'ranked', loss: 'analysis', draw: 'friends' };

interface GuestEndModalProps {
  outcome: GuestOutcome;
  /** Cómo terminó (jaque mate, rey capturado...): va en el tooltip del título. */
  resultText: string;
  onRegister: () => void;
  onRematch: () => void;
  onLogin: () => void;
}

export const GuestEndModal: React.FC<GuestEndModalProps> = ({ outcome, resultText, onRegister, onRematch, onLogin }) => {
  const { t } = useTranslation();
  const featured = FEATURED[outcome];
  // El beneficio que más pega con el resultado va primero.
  const benefits = [...BENEFITS].sort((a, b) => Number(b.key === featured) - Number(a.key === featured));

  const title = outcome === 'win'
    ? t('game:modals.victory')
    : outcome === 'loss' ? t('game:modals.defeat') : t('game:modals.drawTitle');

  return (
    <div className="modal-overlay fade-in">
      <div
        className={`modal-card ge-card ge-card--${outcome}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="ge-title"
        aria-describedby="ge-pitch"
      >
        {/* Resultado */}
        <header className="ge-result">
          <img src="/logo-principal.svg" alt="" className="ge-logo" />
          <h2 className="ge-title" id="ge-title" title={resultText}>{title}</h2>
        </header>

        {/* Gancho según el resultado */}
        <p className="ge-pitch" id="ge-pitch">{t(`game:guestEnd.pitch.${outcome}`)}</p>

        {/* Beneficios */}
        <ul className="ge-benefits">
          {benefits.map(({ key, icon: BIcon, color }) => (
            <li key={key}>
              {/* Cada beneficio también lleva a crear la cuenta. */}
              <button
                type="button"
                className={`ge-benefit ge-c-${color} ${key === featured ? 'is-featured' : ''}`}
                onClick={onRegister}
              >
                <span className="ge-benefit-icon" aria-hidden="true"><BIcon weight="fill" /></span>
                <strong className="ge-benefit-text">{t(`game:guestEnd.benefits.${key}`)}</strong>
              </button>
            </li>
          ))}
        </ul>

        {/* Acciones */}
        <div className="ge-actions">
          <button type="button" className="modal-btn modal-btn-primary ge-register" onClick={onRegister}>
            {t('game:guestEnd.register')} <ArrowRight size={20} weight="bold" />
          </button>
          <button type="button" className="modal-btn modal-btn-secondary ge-rematch" onClick={onRematch}>
            <ArrowCounterClockwise size={18} weight="bold" /> {t('game:guestEnd.rematch')}
          </button>
          <button type="button" className="ge-login" onClick={onLogin}>
            {t('game:guestEnd.login')}
          </button>
        </div>
      </div>
    </div>
  );
};
