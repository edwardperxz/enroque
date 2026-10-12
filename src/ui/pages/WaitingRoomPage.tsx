/**
 * WaitingRoomPage - Waiting room for private matches.
 * Simplified: shows room code, players, and enter button when ready.
 * Auto-joins the room if the user is not the creator.
 */

import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { socketService } from '../../services/socketService';
import { soundManager } from '../../services/soundManager';
import { Warning, GameController } from '@phosphor-icons/react';

interface Player {
  name: string;
  color: 'white' | 'black';
  connected: boolean;
}

export const WaitingRoomPage: React.FC = () => {
  const { t } = useTranslation();
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const [roomInfo, setRoomInfo] = useState<any>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [isCreator, setIsCreator] = useState(false);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [secondPlayerJoined, setSecondPlayerJoined] = useState(false);

  // Ref para que los listeners del socket accedan al roomId sin depender del estado
  const roomIdRef = useRef<string | null>(null);

  useEffect(() => {
    soundManager.init();
  }, []);

  useEffect(() => {
    let mounted = true;
    let joinedRoomId: string | null = null;

    const loadAndJoinRoom = async () => {
      if (!code) return;

      try {
        // 1. Cargar info de la sala
        const response = await api.get(`/rooms/${code}`);
        const room = response.data;
        if (!mounted) return;

        setRoomInfo(room);
        roomIdRef.current = room.id;
        joinedRoomId = room.id;

        const userId = user?.id || localStorage.getItem('userId');
        const isRoomCreator = room.player1Id === userId;
        const alreadyJoined = room.player2Id === userId;
        setIsCreator(isRoomCreator);

        // Si la partida ya est en curso, redirigir directamente
        if (room.status === 'PLAYING') {
          navigate(`/game/${room.id}`, { replace: true });
          return;
        }

        // 2. Conectar socket
        socketService.connect(localStorage.getItem('accessToken') || undefined);

        // 3. Registrar listeners ANTES de unirse a la sala
        const handlePlayerJoined = (data: any) => {
          if (data.roomId !== joinedRoomId) return;
          if (data.player2Name) {
            setPlayers((prev) => {
              const newPlayers = [...prev];
              if (newPlayers.length < 2) {
                newPlayers.push({
                  name: data.player2Name,
                  color: 'black',
                  connected: true,
                });
              } else {
                newPlayers[1] = {
                  name: data.player2Name,
                  color: 'black',
                  connected: true,
                };
              }
              return newPlayers;
            });
            setSecondPlayerJoined(true);
            setRoomInfo((prev: any) => ({
              ...prev,
              player2Name: data.player2Name,
              status: 'PLAYING'
            }));
            soundManager.play('opponent-joined');
          }
        };

        const handleGameState = (data: any) => {
          if (data.gameId !== joinedRoomId) return;
          if (data.state?.status === 'PLAYING') {
            // Solo el joiner navega automticamente al detectar PLAYING.
            // El creador navega manualmente al hacer click en "Iniciar Partida".
            if (!isRoomCreator) {
              navigate(`/game/${joinedRoomId}`);
            }
          }
        };

        socketService.on('player:joined', handlePlayerJoined);
        socketService.on('game:state', handleGameState);

        // 4. Unirse a la sala por socket (recibe game:state del servidor)
        socketService.joinRoom(room.id);

        // 5. Si no es creador y no se ha unido, unirse por API
        if (!isRoomCreator && !alreadyJoined && !room.player2Id) {
          try {
            const joinResponse = await api.post('/rooms/join', {
              roomCode: code,
              playerName: user?.username || 'Jugador',
            });

            // Guardar datos del servidor (roomCode, color asignado)
            localStorage.setItem('roomId', joinResponse.data.roomId);
            localStorage.setItem('roomCode', joinResponse.data.roomCode);
            localStorage.setItem('playerColor', joinResponse.data.playerColor);
            localStorage.setItem('playerName', user?.username || 'Jugador');

            setSecondPlayerJoined(true);
            soundManager.play('opponent-joined');
          } catch (joinErr: any) {
            if (joinErr.response?.status === 400) {
              const freshRoom = await api.get(`/rooms/${code}`);
              if (mounted) {
                setRoomInfo(freshRoom.data);
                if (freshRoom.data.status === 'PLAYING') {
                  setSecondPlayerJoined(true);
                }
              }
            } else {
              console.error('Error joining room:', joinErr);
            }
          }
        }

        // 6. Build players list
        const playerList: Player[] = [
          {
            name: room.player1Name || 'Jugador 1',
            color: 'white',
            connected: true,
          },
        ];

        if (room.player2Name) {
          playerList.push({
            name: room.player2Name,
            color: 'black',
            connected: true,
          });
          setSecondPlayerJoined(true);
        } else {
          playerList.push({
            name: 'Esperando oponente...',
            color: 'black',
            connected: false,
          });
        }

        setPlayers(playerList);
        setLoading(false);

        // Cleanup
        return () => {
          socketService.off('player:joined', handlePlayerJoined);
          socketService.off('game:state', handleGameState);
        };
      } catch (err: any) {
        if (mounted) {
          setError(err.response?.data?.error || 'Error al cargar la sala');
          setLoading(false);
        }
      }
    };

    loadAndJoinRoom();

    return () => {
      mounted = false;
    };
  }, [code, navigate, user]);

  const handleCopyCode = () => {
    if (code) {
      navigator.clipboard.writeText(code);
      setCopied(true);
      soundManager.play('copy-code');
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleStartGame = () => {
    if (roomInfo && secondPlayerJoined) {
      soundManager.play('button-click');
      navigate(`/game/${roomInfo.id}`);
    }
  };

  if (loading) {
    return (
      <div className="play-ai-page">
        <div className="play-ai-container">
          <div className="play-ai-header">
            <div className="spinner"></div>
            <p>{t('room:waiting.loading')}</p>
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="play-ai-page">
        <div className="play-ai-container">
          <div className="play-ai-header">
            <span className="play-ai-icon"><Warning size={48} weight="fill" /></span>
            <h1>Error</h1>
            <p className="play-ai-subtitle">{error}</p>
          </div>
          <button
            className="play-ai-back"
            onClick={() => navigate('/dashboard')}
          >
            {t('room:create.backToDashboard')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="play-ai-page">
      <div className="play-ai-container">
        {/* Header */}
        <div className="play-ai-header">
          <span className="play-ai-icon"><GameController size={48} weight="fill" /></span>
          <h1>{t('room:waiting.title')}</h1>
          <p className="play-ai-subtitle">
            {secondPlayerJoined
              ? t('room:waiting.opponentJoined')
              : t('room:waiting.shareCodePrompt')}
          </p>
        </div>

        {/* Back button */}
        <button
          className="play-ai-back"
          onClick={() => { soundManager.play('button-click'); navigate('/dashboard'); }}
        >
          {t('room:create.backToDashboard')}
        </button>

        {/* Room Code */}
        <div className="waiting-room-code-section">
          <div className="room-code room-code-reveal">{code}</div>
          <button
            className={`btn-copy ${copied ? 'copied' : ''}`}
            onClick={handleCopyCode}
          >
            {copied ? t('room:waiting.copied') : t('room:waiting.copyCode')}
          </button>
        </div>

        {/* Players */}
        <div className="waiting-players-simple">
          {players.map((player, index) => (
            <div
              key={index}
              className={`waiting-player-simple ${player.color} ${!player.connected ? 'empty' : ''}`}
            >
              <div className={`player-avatar-simple ${player.color}`}>
                {player.connected ? player.name.charAt(0).toUpperCase() : '?'}
              </div>
              <div className="player-info-simple">
                <span className="player-name-simple">{player.name}</span>
                <span className="player-color-label">
                  {player.color === 'white' ? `${t('room:waiting.white')}` : `${t('room:waiting.black')}`}
                </span>
              </div>
              <div className={`player-status-dot ${player.connected ? 'connected' : 'disconnected'}`} />
            </div>
          ))}
        </div>

        {/* Status */}
        <div className="waiting-status-simple">
          <span className={`status-dot ${secondPlayerJoined ? 'ready' : 'waiting'}`} />
          {secondPlayerJoined ? t('room:waiting.readyToStart') : t('room:waiting.waitingForOpponent')}
        </div>

        {/* Start Game Button (creator only, when both players joined) */}
        {isCreator && secondPlayerJoined && (
          <button className="play-ai-start-btn" onClick={handleStartGame}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <polygon points="5 3 19 12 5 21 5 3" />
            </svg>
            {t('room:waiting.startGame')}
          </button>
        )}

        {/* Waiting message for joiner */}
        {!isCreator && !secondPlayerJoined && (
          <div className="waiting-message">
            <p>{t('room:waiting.joining')}</p>
          </div>
        )}

        {/* Waiting message for joiner after joining */}
        {!isCreator && secondPlayerJoined && (
          <div className="waiting-message">
            <p>{t('room:waiting.waitForCreator')}</p>
          </div>
        )}
      </div>
    </div>
  );
};
