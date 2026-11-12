import React from 'react';
import type { Icon } from '@phosphor-icons/react';

export type CardColor = 'red' | 'blue' | 'green' | 'yellow' | 'wild';

interface PageHeaderProps {
  /** Icono de la sección, dibujado dentro de una carta de marca. */
  icon: Icon;
  /** Color de carta que identifica la sección. */
  color: CardColor;
  kicker?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Acciones a la derecha (botones, filtros…). */
  actions?: React.ReactNode;
  /** Sustituye la carta-icono por otro elemento (p. ej. un avatar). */
  visual?: React.ReactNode;
}

/**
 * Cabecera común de todas las pantallas: carta de marca con el icono,
 * kicker, título con profundidad y subtítulo. Estilos en styles/theme3d.css.
 */
export const PageHeader: React.FC<PageHeaderProps> = ({ icon: IconCmp, color, kicker, title, subtitle, actions, visual }) => (
  <header className={`ph dsh-c-${color}`}>
    {visual ?? (
      <span className="ph-card" aria-hidden="true">
        <span className="ph-card-oval">
          <IconCmp size={38} weight="fill" />
        </span>
      </span>
    )}
    <div className="ph-text">
      {kicker && <span className="dsh-kicker ph-kicker">{kicker}</span>}
      <h1 className="ph-title">{title}</h1>
      {subtitle && <p className="ph-sub">{subtitle}</p>}
    </div>
    {actions && <div className="ph-actions">{actions}</div>}
  </header>
);

export default PageHeader;
