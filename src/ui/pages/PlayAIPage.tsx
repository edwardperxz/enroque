/**
 * PlayAIPage - Play against AI mode.
 * Allows player to select difficulty, color, and start a game.
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { DifficultySelector } from '../components/DifficultySelector';
import { Difficulty } from '../../ai/types';
import { soundManager } from '../../services/soundManager';
import { Robot, DiceFive, Trophy, Target, Handshake, GameController } from '@phosphor-icons/react';
import BackButton from '../components/BackButton';

type ColorChoice = 'white' | 'black' | 'random';

interface Stats {
  wins: number;
  losses: number;
  draws: number;
  totalGames: number;
}

export const PlayAIPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();

  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [colorChoice, setColorChoice] = useState<ColorChoice>('white');
  const [starting, setStarting] = useState(false);

  // Load stats from localStorage
  const [stats] = useState<Stats>(() => {
    try {
      const saved = localStorage.getItem('ai-stats');
      return saved ? JSON.parse(saved) : { wins: 0, losses: 0, draws: 0, totalGames: 0 };
    } catch {
      return { wins: 0, losses: 0, draws: 0, totalGames: 0 };
    }
  });

  const handleStart = () => {
    soundManager.play('button-click');
    setStarting(true);

    // Generate a unique game ID
    const gameId = `ai-${Date.now()}`;

    // Determine the player color
    let playerColor: 'white' | 'black';
    if (colorChoice === 'random') {
      playerColor = Math.random() > 0.5 ? 'white' : 'black';
    } else {
      playerColor = colorChoice;
    }

    // AI gets the opposite color
    const aiColor = playerColor === 'white' ? 'black' : 'white';

    // Store game config
    localStorage.setItem('ai-game-config', JSON.stringify({
      difficulty,
      playerColor: playerColor,
      aiColor: aiColor,
      isVSMode: true,
    }));

    // Navigate to game with state
    navigate(`/game/${gameId}`, {
      state: {
        vsAI: true,
        difficulty,
        playerColor: playerColor,
        aiColor: aiColor,
        isVSMode: true,
      },
    });
  };

  return (
    <div className="play-ai-page">
      <div className="play-ai-container">
        {/* Back button */}
        <BackButton to="/dashboard" />

        {/* Header */}
        <div className="play-ai-header">
          <div className="play-ai-icon">
            <Robot size={48} weight="fill" />
          </div>
          <h1>{t('ai:title')}</h1>
          <p className="play-ai-subtitle">
            {t('ai:subtitle')}
          </p>
        </div>

        {/* Main Content Card */}
        <div className="play-ai-card">
          {/* Difficulty Selector */}
          <div className="play-ai-section">
            <DifficultySelector value={difficulty} onChange={setDifficulty} />
          </div>

          {/* Color Selection */}
          <div className="play-ai-section color-selection">
            <h3 className="selection-title">
              <Target size={20} weight="fill" />
              {t('ai:chooseColor')}
            </h3>
            <div className="color-options">
              <button
                className={`color-option ${colorChoice === 'white' ? 'active' : ''}`}
                onClick={() => { setColorChoice('white'); soundManager.play('button-click'); }}
              >
                <span className="color-preview white-preview"></span>
                <span className="color-label">{t('ai:whiteFirst')}</span>
              </button>
              <button
                className={`color-option ${colorChoice === 'black' ? 'active' : ''}`}
                onClick={() => { setColorChoice('black'); soundManager.play('button-click'); }}
              >
                <span className="color-preview black-preview"></span>
                <span className="color-label">{t('ai:blackSecond')}</span>
              </button>
              <button
                className={`color-option ${colorChoice === 'random' ? 'active' : ''}`}
                onClick={() => { setColorChoice('random'); soundManager.play('button-click'); }}
              >
                <span className="color-preview random-preview"><DiceFive size={24} weight="fill" /></span>
                <span className="color-label">{t('ai:random')}</span>
              </button>
            </div>
          </div>

          {/* Stats */}
          {stats.totalGames > 0 && (
            <div className="play-ai-section ai-stats-section">
              <h3 className="selection-title">
                <Trophy size={20} weight="fill" />
                {t('ai:yourRecord')}
              </h3>
              <div className="ai-stats-grid">
                <div className="ai-stat-card win">
                  <Trophy size={24} weight="fill" className="stat-icon" />
                  <span className="ai-stat-value">{stats.wins}</span>
                  <span className="ai-stat-label">{t('ai:wins')}</span>
                </div>
                <div className="ai-stat-card loss">
                  <Target size={24} weight="fill" className="stat-icon" />
                  <span className="ai-stat-value">{stats.losses}</span>
                  <span className="ai-stat-label">{t('ai:losses')}</span>
                </div>
                <div className="ai-stat-card draw">
                  <Handshake size={24} weight="fill" className="stat-icon" />
                  <span className="ai-stat-value">{stats.draws}</span>
                  <span className="ai-stat-label">{t('ai:draws')}</span>
                </div>
                <div className="ai-stat-card total">
                  <GameController size={24} weight="fill" className="stat-icon" />
                  <span className="ai-stat-value">{stats.totalGames}</span>
                  <span className="ai-stat-label">{t('ai:games')}</span>
                </div>
              </div>
            </div>
          )}

          {/* Start Button */}
          <button
            className="play-ai-start-btn"
            onClick={handleStart}
            disabled={starting}
          >
            {starting ? t('ai:starting') : t('ai:startGame')}
          </button>
        </div>
      </div>
    </div>
  );
};
