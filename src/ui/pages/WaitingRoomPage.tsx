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
import { Warning, GameController, Copy, Check, Play, ShareNetwork } from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import BackButton from '../components/BackButton';
import { PieceSvg } from '../components/PieceSvg';
import './game/game.css';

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
    // La partida solo se abre con la sesión de sala (color incluido) ya guardada: el servidor
    // puede avisar de PLAYING antes de que llegue la respuesta de /rooms/join y GamePage
    // arrancaría con el color equivocado.
    let sessionReady = false;
    let pendingStart = false;
    const offFns: Array<() => void> = [];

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
        // player*UserId es el usuario registrado; player*Id puede ser un id de sesión (invitados)
        const isRoomCreator = !!userId && (room.player1UserId === userId || room.player1Id === userId);
        const alreadyJoined = !!userId && (room.player2UserId === userId || room.player2Id === userId);
        setIsCreator(isRoomCreator);

        // Sesión de sala para GamePage (también en salas de matchmaking/torneo y al reconectar,
        // donde no se pasa por /rooms/join): sin esto la partida cargaba otra sala o "no encontrada".
        if (isRoomCreator || alreadyJoined) {
          localStorage.setItem('roomId', room.id);
          localStorage.setItem('roomCode', room.roomCode || code);
          localStorage.setItem('playerColor', (isRoomCreator ? room.player1Color : room.player2Color) || (isRoomCreator ? 'WHITE' : 'BLACK'));
          if (user?.username) localStorage.setItem('playerName', user.username);
          sessionReady = true;
        }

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
              if (sessionReady) navigate(`/game/${joinedRoomId}`);
              else pendingStart = true;
            }
          }
        };

        socketService.on('player:joined', handlePlayerJoined);
        socketService.on('game:state', handleGameState);
        offFns.push(
          () => socketService.off('player:joined', handlePlayerJoined),
          () => socketService.off('game:state', handleGameState),
        );

        // 4. Unirse a la sala por socket (recibe game:state del servidor)
        // El servidor busca la sala por CÓDIGO en room:join (con el id no encontraba nada)
        socketService.joinRoom(room.roomCode || code);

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
            sessionReady = true;
            if (pendingStart && mounted) {
              navigate(`/game/${joinResponse.data.roomId}`);
              return;
            }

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
            name: t('game:waitingForOpponent'),
            color: 'black',
            connected: false,
          });
        }

        setPlayers(playerList);
        setLoading(false);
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
      // Los listeners se registran dentro de la función async: se quitan aquí
      offFns.forEach((off) => off());
    };
  }, [code, navigate, user]);

  const inviteUrl = `${window.location.origin}/rooms/${code}/waiting`;
  const canShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const handleShare = async () => {
    try {
      await navigator.share({ title: 'ENROQUE', text: t('room:waiting.shareText', { code }), url: inviteUrl });
    } catch {
      /* cancelado por el usuario */
    }
  };

  const handleCopyCode = () => {
    if (code) {
      navigator.clipboard?.writeText(inviteUrl).catch(() => {});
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
      <div className="wr-page">
        <div className="wr-loading" role="status">
          <div className="waiting-spinner"></div>
          <p>{t('room:waiting.loading')}</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="wr-page">
        <div className="wr-container">
          <BackButton to="/dashboard" />
          <PageHeader icon={Warning} color="red" kicker={t('common:pageKicker.waiting')} title={t('common:error')} subtitle={error} />
        </div>
      </div>
    );
  }

  // Siempre dos asientos: blancas y negras (el segundo vacío hasta que entra el rival).
  const seats: Player[] = [
    players.find((p) => p.color === 'white') || { name: t('room:waiting.waitingForOpponent'), color: 'white', connected: false },
    players.find((p) => p.color === 'black') || { name: t('room:waiting.waitingForOpponent'), color: 'black', connected: false },
  ];

  return (
    <div className="wr-page">
      <div className="wr-container">
        <BackButton to="/dashboard" />

        <PageHeader
          icon={GameController}
          color="green"
          kicker={t('common:pageKicker.waiting')}
          title={t('room:waiting.title')}
          subtitle={secondPlayerJoined ? t('room:waiting.opponentJoined') : t('room:waiting.shareCodePrompt')}
        />

        {/* Código de la sala */}
        <section className="wr-code-card" aria-label={t('room:waiting.copyCode')}>
          <span className="wr-code-label">{t('room:waiting.codeLabel')}</span>
          <div className="wr-code" aria-live="polite">
            {(code || '').split('').map((ch, i) => <span key={i}>{ch}</span>)}
          </div>
          <div className="wr-actions">
            <button
              type="button"
              className={`wr-copy wr-copy--big ${copied ? 'is-copied' : ''}`}
              onClick={handleCopyCode}
            >
              {copied ? <Check size={24} weight="bold" /> : <Copy size={24} weight="bold" />}
              {copied ? t('room:waiting.copied') : t('room:waiting.copyInvite')}
            </button>
            {canShare && (
              <button type="button" className="wr-copy wr-copy--big" onClick={handleShare}>
                <ShareNetwork size={24} weight="bold" /> {t('room:waiting.share')}
              </button>
            )}
          </div>
          <p className="wr-code-hint">{t('room:waiting.codeHint')}</p>
          <p className="wr-code-hint">{t('room:waiting.closeNotice')}</p>
        </section>

        {/* Jugadores */}
        <section className="wr-seats">
          {seats.map((player, index) => (
            <React.Fragment key={player.color}>
              {index === 1 && <span className="wr-vs" aria-hidden="true">VS</span>}
              <div className={`wr-seat ${player.connected ? 'is-ready' : 'is-empty'}`}>
                <span className={`gp-avatar gp-avatar--${player.color} wr-seat-avatar`} aria-hidden="true">
                  {player.connected ? (
                    <PieceSvg piece={{ id: `wr-${player.color}`, type: 'king', color: player.color, position: null, hasMoved: false, originalColor: player.color } as any} />
                  ) : (
                    <span className="wr-seat-q">?</span>
                  )}
                </span>
                <div className="wr-seat-text">
                  <span className="wr-seat-name">{player.name}</span>
                  <span className="wr-seat-color">
                    {player.color === 'white' ? t('room:waiting.white') : t('room:waiting.black')}
                  </span>
                </div>
                <span className={`wr-seat-dot ${player.connected ? 'on' : ''}`} aria-hidden="true" />
              </div>
            </React.Fragment>
          ))}
        </section>

        {/* Estado y acción */}
        <div className={`wr-status ${secondPlayerJoined ? 'is-ready' : ''}`} role="status">
          {!secondPlayerJoined && <span className="gp-thinking-dots" aria-hidden="true"><i /><i /><i /></span>}
          {secondPlayerJoined
            ? (isCreator ? t('room:waiting.readyToStart') : t('room:waiting.waitForCreator'))
            : (isCreator ? t('room:waiting.waitingForOpponent') : t('room:waiting.joining'))}
        </div>

        {isCreator && secondPlayerJoined && (
          <button type="button" className="wr-start" onClick={handleStartGame}>
            <Play size={22} weight="fill" /> {t('room:waiting.startGame')}
          </button>
        )}
      </div>
    </div>
  );
};
