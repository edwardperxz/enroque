import React, { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Lock } from '@phosphor-icons/react';
import { useRankedLock } from './useRankedLock';
import { CardGlyph } from './CardGlyph';
import { JoinRoomForm } from './JoinRoomForm';
import type { DashboardSection } from './sections';
import { soundManager } from '../../../services/soundManager';

/** Inclinación 3D siguiendo el puntero (escribe --rx/--ry/--mx/--my). */
export const useTilt = <T extends HTMLElement>(max = 10) => {
  const ref = useRef<T>(null);
  const onPointerMove = useCallback((e: React.PointerEvent<T>) => {
    const el = ref.current;
    if (!el || e.pointerType === 'touch') return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--ry', `${(x - 0.5) * max * 2}deg`);
    el.style.setProperty('--rx', `${(0.5 - y) * max * 2}deg`);
    el.style.setProperty('--mx', `${x * 100}%`);
    el.style.setProperty('--my', `${y * 100}%`);
  }, [max]);
  const onPointerLeave = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
  }, []);
  return { ref, onPointerMove, onPointerLeave };
};

/** Carta en miniatura con el lenguaje visual de la marca. */
export const MiniCard: React.FC<{ section: DashboardSection; size?: 'sm' | 'md' | 'lg'; showIcon?: boolean }> = ({ section, size = 'md', showIcon = false }) => {
  const Icon = section.icon;
  return (
    <span className={`dsh-minicard dsh-minicard--${size} dsh-c-${section.color} ${showIcon ? 'dsh-minicard--icon' : ''}`} aria-hidden="true">
      {showIcon
        ? <Icon weight="fill" className="dsh-minicard-glyph dsh-minicard-icon" />
        : <CardGlyph glyph={section.glyph} value={section.value} className="dsh-minicard-glyph" />}
    </span>
  );
};

export const SectionCard: React.FC<{ section: DashboardSection; size?: 'lg' | 'sm'; index?: number }> = ({ section, size = 'lg', index = 0 }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const tilt = useTilt<HTMLDivElement>(size === 'lg' ? 8 : 12);
  const Icon = section.icon;
  const rankedLock = useRankedLock();
  const locked = section.id === 'ranked' && rankedLock.locked;
  const go = () => {
    if (!section.route || locked) return;
    soundManager.play('card-draw');
    navigate(section.route);
  };
  const k = `dashboard:sections.${section.id}`;
  const style = { '--i': index } as React.CSSProperties;
  const hint = section.hasHint && !(section.id === 'ranked' && !locked);

  if (size === 'sm') {
    return (
      <div className={`dsh-scard dsh-scard--sm dsh-c-${section.color}`} style={style} {...tilt}>
        <button type="button" className="dsh-scard-inner" onClick={go}>
          <MiniCard section={section} size="sm" />
          <span className="dsh-scard-text">
            <span className="dsh-scard-title"><Icon size={16} weight="fill" /> {t(`${k}.title`)}</span>
            <span className="dsh-scard-desc">{t(`${k}.desc`)}</span>
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className={`dsh-scard dsh-scard--lg dsh-c-${section.color}${locked ? ' is-locked' : ''}`} data-section={section.id} style={style} {...tilt}>
      <div className="dsh-scard-inner">
        <span className="dsh-scard-shine" aria-hidden="true" />
        <div className="dsh-scard-head">
          <MiniCard section={section} size="md" />
          <h3 className="dsh-scard-title"><Icon size={20} weight="fill" /> <span>{t(`${k}.title`)}</span></h3>
        </div>
        <p className="dsh-scard-desc">{t(`${k}.desc`)}</p>
        <div className="dsh-scard-foot">
          {section.id === 'join' ? (
            <JoinRoomForm />
          ) : locked ? (
            <button type="button" className="dsh-btn dsh-btn--ghost dsh-btn--locked" disabled>
              <Lock size={18} weight="fill" /> {t('dashboard:rankedLock.progress', { played: rankedLock.played, required: rankedLock.required })}
            </button>
          ) : (
            <button type="button" className={`dsh-btn dsh-btn--${section.color}`} onClick={go}>
              <span className="dsh-btn-label">{t(`${k}.cta`)}</span> <ArrowRight size={18} weight="bold" />
            </button>
          )}
          {/* La pista siempre ocupa su hueco: todas las cartas miden igual */}
          <small className="dsh-scard-hint" aria-hidden={!hint || undefined}>{hint ? t(`${k}.hint`) : ' '}</small>
        </div>
      </div>
    </div>
  );
};
