/**
 * DifficultySelector component.
 * Visual selector for AI difficulty with descriptions and time estimates.
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Difficulty } from '../../ai/types';
import { Plant, Sword, Fire, Crown, Check, Info } from '@phosphor-icons/react';

interface DifficultyOption {
  value: Difficulty;
  labelKey: string;
  icon: React.ElementType;
  descKey: string;
  feedback: string;
}

const OPTIONS: DifficultyOption[] = [
  {
    value: 'easy',
    labelKey: 'ai:difficulty.easy',
    icon: Plant,
    descKey: 'ai:difficulty.easyDesc',
    feedback: 'Perfecto para aprender y practicar sin presión. La IA cometerá errores deliberadamente para darte ventaja.',
  },
  {
    value: 'medium',
    labelKey: 'ai:difficulty.medium',
    icon: Sword,
    descKey: 'ai:difficulty.mediumDesc',
    feedback: 'Un buen desafío para jugadores con algo de experiencia. Balance entre estrategia y errores ocasionales.',
  },
  {
    value: 'hard',
    labelKey: 'ai:difficulty.hard',
    icon: Fire,
    descKey: 'ai:difficulty.hardDesc',
    feedback: 'Para jugadores avanzados que buscan un reto serio. La IA planifica varios movimientos adelante.',
  },
  {
    value: 'expert',
    labelKey: 'ai:difficulty.expert',
    icon: Crown,
    descKey: 'ai:difficulty.expertDesc',
    feedback: 'Solo para maestros. ¡Prepárate para sufrir! La IA juega de manera casi perfecta y aprovecha cada error.',
  },
];

interface DifficultySelectorProps {
  value: Difficulty;
  onChange: (difficulty: Difficulty) => void;
}

export const DifficultySelector: React.FC<DifficultySelectorProps> = ({ value, onChange }) => {
  const { t } = useTranslation();
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div className="difficulty-selector">
      <div className="selector-title-container">
        <h3 className="selector-title">{t('ai:difficulty.title')}</h3>
        <div className="info-tooltip-wrapper">
          <button
            className="info-tooltip-btn"
            onClick={() => setShowTooltip(!showTooltip)}
            onMouseEnter={() => setShowTooltip(true)}
            onMouseLeave={() => setShowTooltip(false)}
            aria-label="Información sobre dificultades"
          >
            <span className="info-icon-text">i</span>
          </button>
          {showTooltip && (
            <div className="info-tooltip">
              <div className="info-tooltip-header">
                <Info size={18} weight="fill" />
                <span>¿Qué significa cada dificultad?</span>
              </div>
              <div className="info-tooltip-content">
                {OPTIONS.map((option) => {
                  const IconComp = option.icon;
                  return (
                    <div key={option.value} className="info-tooltip-item">
                      <div className="info-tooltip-item-header">
                        <IconComp size={16} weight="fill" />
                        <strong>{t(option.labelKey)}</strong>
                      </div>
                      <p>{option.feedback}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
      <div className="difficulty-grid">
        {OPTIONS.map((option) => {
          const IconComp = option.icon;
          return (
            <button
              key={option.value}
              className={`difficulty-card ${value === option.value ? 'active' : ''}`}
              onClick={() => onChange(option.value)}
            >
              <span className="difficulty-icon-svg">
                <IconComp size={32} weight="fill" />
              </span>
              <span className="difficulty-label">{t(option.labelKey)}</span>
              {value === option.value && (
                <span className="difficulty-check">
                  <Check size={20} weight="bold" />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
