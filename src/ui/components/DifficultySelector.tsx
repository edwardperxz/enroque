/**
 * DifficultySelector — dificultades de la IA como cartas de color.
 * Cada carta muestra icono, nombre, descripción breve y un indicador de nivel (1–4).
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Difficulty } from '../../ai/types';
import { Plant, Sword, Fire, Crown, Check } from '@phosphor-icons/react';
import type { Icon } from '@phosphor-icons/react';

export interface DifficultyOption {
  value: Difficulty;
  level: 1 | 2 | 3 | 4;
  icon: Icon;
  /** Color de carta de la marca. */
  color: 'green' | 'blue' | 'red' | 'wild';
}

export const DIFFICULTY_OPTIONS: DifficultyOption[] = [
  { value: 'easy', level: 1, icon: Plant, color: 'green' },
  { value: 'medium', level: 2, icon: Sword, color: 'blue' },
  { value: 'hard', level: 3, icon: Fire, color: 'red' },
  { value: 'expert', level: 4, icon: Crown, color: 'wild' },
];

interface DifficultySelectorProps {
  value: Difficulty;
  onChange: (difficulty: Difficulty) => void;
}

export const DifficultySelector: React.FC<DifficultySelectorProps> = ({ value, onChange }) => {
  const { t } = useTranslation();
  return (
    <div className="pa-diff" role="radiogroup" aria-label={t('ai:difficulty.title')}>
      {DIFFICULTY_OPTIONS.map((o) => {
        const IconComp = o.icon;
        const active = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            className={`pa-diff-card dsh-c-${o.color} ${active ? 'is-active' : ''}`}
            style={{ '--i': o.level } as React.CSSProperties}
            onClick={() => onChange(o.value)}
          >
            <span className="pa-diff-oval" aria-hidden="true">
              <IconComp weight="fill" className="pa-diff-icon" />
            </span>
            <span className="pa-diff-name">{t(`ai:difficulty.${o.value}`)}</span>
            <span className="pa-diff-desc">{t(`ai:difficulty.${o.value}Desc`)}</span>
            <span className="pa-diff-level" aria-label={t('ai:summary.level', { n: o.level })}>
              {[1, 2, 3, 4].map((n) => <span key={n} className={n <= o.level ? 'is-on' : ''} />)}
            </span>
            {active && (
              <span className="pa-diff-check" aria-hidden="true"><Check size={14} weight="bold" /></span>
            )}
          </button>
        );
      })}
    </div>
  );
};
