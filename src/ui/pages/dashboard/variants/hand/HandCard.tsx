import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useRankedLock } from '../../useRankedLock';
import { ArrowRight, ArrowCounterClockwise } from '@phosphor-icons/react';
import type { DashboardSection, SectionId } from '../../sections';
import { useTilt } from '../../SectionCard';
import { JoinRoomForm } from '../../JoinRoomForm';
import { soundManager } from '../../../../../services/soundManager';

export type HandCardSize = 'lg' | 'md';

/** Cara visible: el ICONO de la sección indica a dónde lleva la carta. */
const HandCardFront: React.FC<{ section: DashboardSection; title: string; flipped: boolean; onFlip: () => void }> = ({
  section, title, flipped, onFlip,
}) => {
  const { t } = useTranslation();
  const Icon = section.icon;
  return (
    <button
      type="button"
      className="hc-face hc-front"
      onClick={onFlip}
      aria-expanded={flipped}
      aria-label={`${title}. ${t('dashboard:hand.flip')}`}
      tabIndex={flipped ? -1 : 0}
    >
      <span className="hc-corner hc-corner--tl" aria-hidden="true"><Icon weight="fill" /></span>
      <span className="hc-corner hc-corner--br" aria-hidden="true"><Icon weight="fill" /></span>
      <span className="hc-oval" aria-hidden="true">
        <Icon weight="fill" className="hc-icon" />
      </span>
      <span className="hc-name">{title}</span>
    </button>
  );
};

/** Reverso: descripción y acción de la sección. */
const HandCardBack: React.FC<{ section: DashboardSection; title: string; flipped: boolean; onClose: () => void }> = ({
  section, title, flipped, onClose,
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const Icon = section.icon;
  const k = `dashboard:sections.${section.id}`;
  const rankedLock = useRankedLock();
  const locked = section.id === 'ranked' && rankedLock.locked;

  const go = () => {
    if (!section.route || locked) return;
    soundManager.play('card-draw');
    navigate(section.route);
  };

  return (
    <div className="hc-face hc-back" aria-hidden={!flipped}>
      <header className="hc-back-head">
        <span className="hc-back-icon" aria-hidden="true"><Icon weight="fill" /></span>
        <h3 className="hc-back-title">{title}</h3>
      </header>
      <p className="hc-back-desc">{t(`${k}.desc`)}</p>
      {/* Las acciones solo se montan con la carta girada (evita foco en elementos ocultos) */}
      {flipped && (section.id === 'join' ? (
        <JoinRoomForm autoFocus />
      ) : locked ? (
        <button type="button" className="dsh-btn dsh-btn--cream hc-cta dsh-btn--locked" disabled>
          {t('dashboard:rankedLock.progress', { played: rankedLock.played, required: rankedLock.required })}
        </button>
      ) : (
        <button
          type="button"
          className="dsh-btn dsh-btn--cream hc-cta"
          onClick={go}
          autoFocus
          aria-label={section.hasCta ? undefined : `${t('dashboard:hand.open')}: ${title}`}
        >
          {/* Sin CTA propia: verbo corto (el título ya está en la cabecera y no cabría en el botón) */}
          {section.hasCta ? t(`${k}.cta`) : t('dashboard:hand.open')} <ArrowRight size={16} weight="bold" />
        </button>
      ))}
      <button
        type="button"
        className="hc-back-close"
        onClick={onClose}
        tabIndex={flipped ? 0 : -1}
        aria-label={t('dashboard:hand.back')}
        title={t('dashboard:hand.back')}
      >
        <ArrowCounterClockwise weight="bold" />
      </button>
    </div>
  );
};

interface HandCardProps {
  section: DashboardSection;
  /** Posición en el abanico. */
  index: number;
  total: number;
  size: HandCardSize;
  flipped: boolean;
  onFlip: (id: SectionId | null) => void;
}

/**
 * Carta de la mano. El <li> solo ocupa su lugar en el abanico y NO se mueve (zona de
 * hover estable); la capa interior `.hc-lift` se eleva e inclina siguiendo el cursor y
 * `.hc-flip` gira la carta para mostrar el reverso.
 */
export const HandCard: React.FC<HandCardProps> = ({ section, index, total, size, flipped, onFlip }) => {
  const { t } = useTranslation();
  const tilt = useTilt<HTMLLIElement>(9);
  const title = t(`dashboard:sections.${section.id}.title`);
  const offset = index - (total - 1) / 2;
  // Letras de la palabra más larga del título: el CSS reduce la fuente para que quepa entera sin guiones
  const titleLen = Math.max(...title.split(/\s+/).map((w) => w.length));
  const style = {
    '--offset': offset, '--abs': Math.abs(offset), '--i': index, '--title-len': titleLen,
  } as React.CSSProperties;

  return (
    <li
      className={`hc hc--${size} dsh-c-${section.color} ${flipped ? 'is-flipped' : ''}`}
      style={style}
      {...tilt}
    >
      <div className="hc-lift">
        <div className="hc-flip">
          <HandCardFront
            section={section}
            title={title}
            flipped={flipped}
            onFlip={() => { soundManager.play('card-draw'); onFlip(section.id); }}
          />
          <HandCardBack section={section} title={title} flipped={flipped} onClose={() => onFlip(null)} />
        </div>
      </div>
    </li>
  );
};

/** Abanico de cartas. */
export const HandFan: React.FC<{
  sections: DashboardSection[];
  size: HandCardSize;
  flipped: SectionId | null;
  onFlip: (id: SectionId | null) => void;
}> = ({ sections, size, flipped, onFlip }) => (
  <ul className={`hc-fan hc-fan--${size}`}>
    {sections.map((s, i) => (
      <HandCard key={s.id} section={s} index={i} total={sections.length} size={size} flipped={flipped === s.id} onFlip={onFlip} />
    ))}
  </ul>
);
