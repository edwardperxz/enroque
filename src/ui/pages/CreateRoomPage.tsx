/**
 * CreateRoomPage - Play against another player (private room).
 * Simplified to match PlayAIPage style: choose color, create room, share code.
 */

import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { soundManager } from '../../services/soundManager';
import { GameController, DiceFive } from '@phosphor-icons/react';

type ColorChoice = 'white' | 'black' | 'random';

export const CreateRoomPage: React.FC = () => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [colorChoice, setColorChoice] = useState<ColorChoice>('white');
  const [creating, setCreating] = useState(false);
  const [createdRoom, setCreatedRoom] = useState<{ roomId: string; roomCode: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const handleCreate = async () => {
    soundManager.play('button-click');
    setCreating(true);

    let playerColor = colorChoice;
    if (colorChoice === 'random') {
      playerColor = Math.random() > 0.5 ? 'white' : 'black';
    }

    try {
      const response = await api.post('/rooms/create', {
        playerName: user?.username || 'Jugador',
        playerColor,
        timePerTurn: 3,
        private: true,
        allowSpectators: true,
      });

      const { roomId, roomCode } = response.data;

      // Store room info
      localStorage.setItem('roomId', roomId);
      localStorage.setItem('roomCode', roomCode);
      localStorage.setItem('playerColor', playerColor.toUpperCase());
      localStorage.setItem('playerName', user?.username || 'Jugador');

      setCreatedRoom({ roomId, roomCode });
    } catch (err: any) {
      console.error('Error creating room:', err);
    } finally {
      setCreating(false);
    }
  };

  const handleCopyCode = () => {
    if (createdRoom?.roomCode) {
      navigator.clipboard.writeText(createdRoom.roomCode);
      setCopied(true);
      soundManager.play('copy-code');
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleEnterRoom = () => {
    if (createdRoom) {
      soundManager.play('button-click');
      navigate(`/rooms/${createdRoom.roomCode}/waiting`);
    }
  };

  // After room created — show code (like PlayAIPage goes to game)
  if (createdRoom) {
    return (
      <div className="play-ai-page">
        <div className="play-ai-container">
          {/* Header */}
          <div className="play-ai-header">
            <span className="play-ai-icon"><GameController size={48} weight="fill" /></span>
            <h1>{t('room:create.roomCreated')}</h1>
            <p className="play-ai-subtitle">
              {t('room:create.shareCodePrompt')}
            </p>
          </div>

          {/* Back button */}
          <button
            className="play-ai-back"
            onClick={() => { soundManager.play('button-click'); navigate('/dashboard'); }}
          >
            {t('room:create.backToDashboard')}
          </button>

          {/* Room Code Display */}
          <div className="room-code-created">
            <div className="room-code room-code-reveal">{createdRoom.roomCode}</div>
          </div>

          {/* Actions */}
          <div className="created-room-actions">
            <button
              className={`btn-copy ${copied ? 'copied' : ''}`}
              onClick={handleCopyCode}
            >
              {copied ? (
                <>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                  {t('room:create.copied')}
                </>
              ) : (
                <>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                  {t('room:create.copyCode')}
                </>
              )}
            </button>

            <button className="btn-enter" onClick={handleEnterRoom}>
              {t('room:create.enterRoom')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Room creation form — same structure as PlayAIPage
  return (
    <div className="play-ai-page">
      <div className="play-ai-container">
        {/* Header */}
        <div className="play-ai-header">
          <span className="play-ai-icon"><GameController size={48} weight="fill" /></span>
          <h1>{t('room:create.title')}</h1>
          <p className="play-ai-subtitle">
            {t('room:create.shareCodePrompt')}
          </p>
        </div>

        {/* Back button */}
        <button
          className="play-ai-back"
          onClick={() => { soundManager.play('button-click'); navigate('/dashboard'); }}
        >
          Volver al Dashboard
        </button>

        {/* Color Selection */}
        <div className="color-selection">
          <h3 className="selection-title">{t('room:create.chooseColor')}</h3>
          <div className="color-options">
            <button
              className={`color-option ${colorChoice === 'white' ? 'active' : ''}`}
              onClick={() => { setColorChoice('white'); soundManager.play('button-click'); }}
            >
              <span className="color-preview white-preview"></span>
              <span className="color-label">{t('room:create.whiteFirst')}</span>
            </button>
            <button
              className={`color-option ${colorChoice === 'black' ? 'active' : ''}`}
              onClick={() => { setColorChoice('black'); soundManager.play('button-click'); }}
            >
              <span className="color-preview black-preview"></span>
              <span className="color-label">{t('room:create.blackSecond')}</span>
            </button>
            <button
              className={`color-option ${colorChoice === 'random' ? 'active' : ''}`}
              onClick={() => { setColorChoice('random'); soundManager.play('button-click'); }}
            >
              <span className="color-preview random-preview"><DiceFive size={24} weight="fill" /></span>
              <span className="color-label">{t('room:create.random')}</span>
            </button>
          </div>
        </div>

        {/* Create Button */}
        <button
          className="play-ai-start-btn"
          onClick={handleCreate}
          disabled={creating}
        >
          {creating ? t('room:create.creating') : t('room:create.createRoom')}
        </button>
      </div>
    </div>
  );
};
