import React from 'react';
import type { Icon } from '@phosphor-icons/react';

export type Tone = 'red' | 'blue' | 'green' | 'yellow' | 'wild';

/** Sección de las páginas informativas: mini-carta con icono, título y contenido. */
export const InfoSection: React.FC<{
  id?: string;
  icon: Icon;
  tone: Tone;
  title: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}> = ({ id, icon: IconCmp, tone, title, children, className = '' }) => (
  <section id={id} className={`ip-section ip-tone--${tone} ${className}`}>
    <header className="ip-section-head">
      <span className="ip-mini" aria-hidden="true">
        <span className="ip-mini-oval">
          <IconCmp size={20} weight="fill" />
        </span>
      </span>
      <h2>{title}</h2>
    </header>
    <div className="ip-section-body">{children}</div>
  </section>
);

export default InfoSection;
