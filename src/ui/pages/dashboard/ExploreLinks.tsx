import React from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { SECTIONS } from './sections';

/** Accesos secundarios en una sola fila compacta: solo icono y nombre. */
export const ExploreLinks: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <nav className="dsh-explore-links" aria-label={t('dashboard:groups.explore')}>
      {SECTIONS.filter((s) => s.group === 'explore').map((s) => {
        const Icon = s.icon;
        return (
          <button key={s.id} type="button" className={`dsh-explore-link dsh-c-${s.color}`} onClick={() => s.route && navigate(s.route)}>
            <Icon size={18} weight="fill" /> {t(`dashboard:sections.${s.id}.title`)}
          </button>
        );
      })}
    </nav>
  );
};
