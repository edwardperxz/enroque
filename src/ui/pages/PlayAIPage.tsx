/**
 * PlayAIPage — Jugar contra la IA.
 * Configuración (dificultad y color) a la izquierda y, a la derecha, el panel
 * "Tu rival" que resume la elección, muestra tu historial y arranca la partida.
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useLocation } from 'react-router-dom';
import { DifficultySelector, DIFFICULTY_OPTIONS } from '../components/DifficultySelector';
import { Difficulty } from '../../ai/types';
import { soundManager } from '../../services/soundManager';
import { pruneAIGames, readAIStats } from '../../services/aiGameStore';
import { Robot, Trophy, Target, Handshake, GameController, Play, Shuffle } from '@phosphor-icons/react';
import BackButton from '../components/BackButton';
import { PageHeader } from '../components/PageHeader';
import { PieceSvg } from '../components/PieceSvg';
import type { Piece } from '../../core/piece';
import './playAi.css';

type ColorChoice = 'white' | 'black' | 'random';

interface Stats {
  wins: number;
  losses: number;
  draws: number;
  totalGames: number;
}

const king = (color: 'white' | 'black'): Piece => ({
  id: `preview-king-${color}`,
  type: 'king',
  color,
  position: null,
  hasMoved: false,
  originalColor: color,
});

/** Vista previa de la pieza para cada opción de color. */
const ColorPreview: React.FC<{ choice: ColorChoice }> = ({ choice }) => {
  if (choice === 'random') {
    return (
      <span className="pa-piece pa-piece--random" aria-hidden="true">
        <span className="pa-piece-half pa-piece-half--w"><PieceSvg piece={king('white')} /></span>
        <span className="pa-piece-half pa-piece-half--b"><PieceSvg piece={king('black')} /></span>
        <Shuffle size={18} weight="bold" className="pa-piece-shuffle" />
      </span>
    );
  }
  return (
    <span className={`pa-piece pa-piece--${choice}`} aria-hidden="true">
      <PieceSvg piece={king(choice)} />
    </span>
  );
};

const COLOR_CHOICES: ColorChoice[] = ['white', 'black', 'random'];

export const PlayAIPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const wantsTutorial = !!(useLocation().state as { tutorial?: boolean } | null)?.tutorial;

  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [colorChoice, setColorChoice] = useState<ColorChoice>('white');
  const [starting, setStarting] = useState(false);

  const [stats] = useState<Stats>(() => readAIStats());

  const level = DIFFICULTY_OPTIONS.find((o) => o.value === difficulty)!;
  const LevelIcon = level.icon;

  const pickDifficulty = (d: Difficulty) => {
    soundManager.play('button-click');
    setDifficulty(d);
  };
  const pickColor = (c: ColorChoice) => {
    soundManager.play('button-click');
    setColorChoice(c);
  };

  const handleStart = () => {
    soundManager.play('button-click');
    setStarting(true);
    const gameId = `ai-${Date.now()}`;
    // Las partidas contra la IA no se guardan: al empezar otra, la anterior se borra.
    pruneAIGames();
    const playerColor: 'white' | 'black' =
      colorChoice === 'random' ? (Math.random() > 0.5 ? 'white' : 'black') : colorChoice;
    const aiColor = playerColor === 'white' ? 'black' : 'white';

    localStorage.setItem('ai-game-config', JSON.stringify({ difficulty, playerColor, aiColor, isVSMode: true }));
    navigate(`/game/${gameId}`, { state: { vsAI: true, difficulty, playerColor, aiColor, isVSMode: true, ...(wantsTutorial ? { tutorial: true } : {}) } });
  };

  const record = [
    { key: 'wins', value: stats.wins, icon: Trophy, color: 'green' },
    { key: 'losses', value: stats.losses, icon: Target, color: 'red' },
    { key: 'draws', value: stats.draws, icon: Handshake, color: 'yellow' },
    { key: 'games', value: stats.totalGames, icon: GameController, color: 'blue' },
  ] as const;

  return (
    <div className="play-ai-page pa-page">
      <div className="pa-container">
        <BackButton to="/dashboard" />
        <PageHeader icon={Robot} color="wild" kicker={t('common:pageKicker.playAi')} title={t('ai:title')} subtitle={t('ai:subtitle')} />

        <div className="pa-layout">
          {/* Configuración */}
          <div className="pa-setup">
            <section className="pa-panel">
              <h2 className="pa-panel-title"><span className="pa-step">1</span> {t('ai:difficulty.title')}</h2>
              <DifficultySelector value={difficulty} onChange={pickDifficulty} />
            </section>

            <section className="pa-panel">
              <h2 className="pa-panel-title"><span className="pa-step">2</span> {t('ai:chooseColor')}</h2>
              <div className="pa-colors" role="radiogroup" aria-label={t('ai:chooseColor')}>
                {COLOR_CHOICES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={colorChoice === c}
                    className={`pa-color ${colorChoice === c ? 'is-active' : ''}`}
                    onClick={() => pickColor(c)}
                  >
                    <ColorPreview choice={c} />
                    <span className="pa-color-name">{t(`ai:colorName.${c}`)}</span>
                    <span className="pa-color-hint">{t(`ai:colorHint.${c}`)}</span>
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* Resumen: tu rival */}
          <aside className={`pa-summary dsh-c-${level.color}`} aria-live="polite">
            <span className="dsh-kicker pa-summary-kicker">{t('ai:summary.opponent')}</span>
            <div className="pa-rival">
              <span className="pa-rival-card" aria-hidden="true">
                <span className="pa-rival-oval"><Robot weight="fill" /></span>
                <span className="pa-rival-badge"><LevelIcon weight="fill" /></span>
              </span>
              <div className="pa-rival-text">
                <h2 className="pa-rival-name">{t(`ai:difficulty.${difficulty}`)}</h2>
                <span className="pa-rival-level">{t('ai:summary.level', { n: level.level })}</span>
              </div>
            </div>
            <p className="pa-rival-desc">{t(`ai:difficulty.${difficulty}Feedback`)}</p>

            <div className="pa-you">
              <span className="pa-you-label">{t('ai:summary.youPlay')}</span>
              <span className="pa-you-value">
                <ColorPreview choice={colorChoice} />
                <span>
                  <strong>{t(`ai:colorName.${colorChoice}`)}</strong>
                  <small>{t(`ai:colorHint.${colorChoice}`)}</small>
                </span>
              </span>
            </div>

            <div className="pa-record">
              <span className="pa-you-label">{t('ai:yourRecord')}</span>
              {stats.totalGames > 0 ? (
                <ul className="pa-record-grid">
                  {record.map(({ key, value, icon: RIcon, color }) => (
                    <li key={key} className={`pa-record-item dsh-c-${color}`}>
                      <RIcon size={16} weight="fill" />
                      <strong>{value}</strong>
                      <span>{t(`ai:${key}`)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="pa-record-empty">{t('ai:summary.noGames')}</p>
              )}
            </div>

            <button type="button" className="dsh-btn dsh-btn--red dsh-btn--xl pa-start" onClick={handleStart} disabled={starting}>
              <Play size={22} weight="fill" /> {starting ? t('ai:starting') : t('ai:startGame')}
            </button>
          </aside>
        </div>
      </div>
    </div>
  );
};
