import React, { useEffect, useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import { socketService } from '../../services/socketService';
import { Board } from '../components/Board';
import { CurrentCard } from '../components/CurrentCard';
import { GameManager } from '../../core/game-state';
import { soundManager } from '../../services/soundManager';
import { Eye, Users, ClockCounterClockwise, Trophy, Handshake, ChartBar, House } from '@phosphor-icons/react';
import { useAuth } from '../../contexts/AuthContext';
import { PlayerStrip } from '../components/PlayerStrip';
import { boardFromServer, moveFromServerRow } from './game-utils';
import { MoveEntry, isSpecialMove } from '../components/MoveEntry';
import type { Position, File, Rank } from '../../core/position';
import './game/game.css';
import BackButton from '../components/BackButton';

interface RoomData {
  id: string;
  roomCode: string;
  status: string;
  player1Name: string;
  player2Name: string | null;
  player1Color?: string | null;
  player1Id?: string | null;
  player1UserId?: string | null;
  winnerId?: string | null;
  currentTurn: string;
  boardState: string;
  cardState: string;
  movesRemaining: number;
  turnStartedAt: string | null;
  moves: any[];
}

/** "e2" + "e4" → jugada para resaltar en el tablero. */
const parseLastMove = (from?: string, to?: string): { from: Position; to: Position } | null => {
  const parse = (sq?: string): Position | null => {
    if (!sq || sq.length < 2) return null;
    const rank = parseInt(sq.charAt(1));
    if (isNaN(rank)) return null;
    return { file: sq.charAt(0) as File, rank: rank as Rank };
  };
  const f = parse(from);
  const t = parse(to);
  return f && t ? { from: f, to: t } : null;
};

export const SpectatePage: React.FC = () => {
  const { t } = useTranslation();
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  /** El espectador cerró el aviso de fin para seguir mirando el tablero final. */
  const [endDismissed, setEndDismissed] = useState(false);
  const endSoundRef = useRef(false);
  const [room, setRoom] = useState<RoomData | null>(null);
  const [gameState, setGameState] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [spectatorCount, setSpectatorCount] = useState(0);
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const historyListRef = useRef<HTMLOListElement>(null);
  const gameManagerRef = useRef<GameManager | null>(null);

  useEffect(() => {
    soundManager.init();
  }, []);

  // Aviso sonoro (una vez) cuando la partida que se mira termina.
  useEffect(() => {
    const over = gameState?.phase === 'finished' || gameState?.phase === 'draw';
    if (over && !endSoundRef.current) {
      endSoundRef.current = true;
      soundManager.play(gameState?.phase === 'draw' ? 'draw' : 'victory');
    }
  }, [gameState?.phase]);

  useEffect(() => {
    if (!code) return;

    // Track listeners to clean up
    const listeners: Array<[string, (...args: any[]) => void]> = [];

    const registerListener = (event: string, handler: (...args: any[]) => void) => {
      socketService.on(event, handler);
      listeners.push([event, handler]);
    };

    joinAsSpectator(code, registerListener);

    return () => {
      // Clean up all socket listeners registered by this component
      for (const [event, handler] of listeners) {
        socketService.off(event, handler);
      }
      if (room?.id) {
        socketService.send('game:leave-spectate', room.id);
      }
    };
  }, [code]);

  const joinAsSpectator = async (roomCode: string, registerListener: (event: string, handler: (...args: any[]) => void) => void) => {
    try {
      // First get room info via API
      const res = await fetch(`/api/rooms/${roomCode}`);
      if (!res.ok) {
        setError(t('spectate:notFound'));
        setLoading(false);
        return;
      }

      const roomData = await res.json();

      if (roomData.status !== 'PLAYING') {
        setError(t('spectate:notInProgress'));
        setLoading(false);
        return;
      }

      // Connect as spectator
      const handleConnected = () => {
        setConnectionStatus('connected');
        socketService.send('game:spectate', roomData.id);
      };
      registerListener('connected', handleConnected);

      const handleGameState = (data: any) => {
        if (data.gameId === roomData.id) {
          setRoom(data.state);
          applyServerState(data.state);
          setLoading(false);
        }
      };
      registerListener('game:state', handleGameState);

      const handleGameMove = (data: any) => {
        if (data.gameId === roomData.id && data.state) {
          applyServerState(data.state);
        }
      };
      registerListener('game:move', handleGameMove);

      const handleGameCardPlayed = (data: any) => {
        if (data.gameId === roomData.id && data.state) {
          applyServerState(data.state);
        }
      };
      registerListener('game:play-card', handleGameCardPlayed);

      registerListener('game:chat', () => {
        // Ignore chat for spectators (or could display it)
      });

      const handleSpectatorCount = (data: any) => {
        if (data.gameId === roomData.id) {
          setSpectatorCount(data.count - 2); // Subtract 2 players
        }
      };
      registerListener('spectator:count', handleSpectatorCount);

      const handleDisconnected = () => {
        setConnectionStatus('disconnected');
      };
      registerListener('disconnected', handleDisconnected);

      // El servidor rechaza la vista (partida terminada, espectadores no permitidos…):
      // sin esto la pantalla se quedaba para siempre en «Conectando como espectador».
      registerListener('spectate:error', (data: any) => {
        setError(data?.message || t('spectate:joinError'));
        setLoading(false);
      });

      // Connect socket
      socketService.connect(localStorage.getItem('accessToken') || undefined);
      setRoom(roomData);

      // Con sesión iniciada el socket ya está abierto (AuthContext lo conecta al entrar)
      // y no volverá a llegar 'connected': hay que pedir la vista de espectador ya.
      if (socketService.isConnected()) handleConnected();
    } catch (err: any) {
      setError(t('spectate:joinError'));
      setLoading(false);
    }
  };

  const applyServerState = (serverState: any) => {
    try {
      const parsedBoard = JSON.parse(serverState.boardState);
      const parsedCards = JSON.parse(serverState.cardState);

      const playersObj = new Map();
      playersObj.set('white', { color: 'white', savedWild: null });
      playersObj.set('black', { color: 'black', savedWild: null });

      let gm = gameManagerRef.current;
      if (!gm) {
        gm = new GameManager();
        gameManagerRef.current = gm;
      }

      const deckCards: any[] | null = Array.isArray(parsedCards?.deck)
        ? parsedCards.deck
        : (Array.isArray(parsedCards?.deck?.cards) ? parsedCards.deck.cards : null);

      // Create state object directly for display
      const displayState = {
        board: boardFromServer(parsedBoard),
        players: playersObj,
        currentPlayer: serverState.currentTurn?.toLowerCase() || 'white',
        currentCard: parsedCards?.currentCard || null,
        movesRemaining: serverState.movesRemaining ?? 0,
        // Fin de partida: el servidor la cierra (FINISHED) y el estado de los jugadores
        // dice cómo (jaque mate, rey capturado o tablas).
        phase: serverState.status === 'FINISHED'
          ? (parsedBoard?.phase === 'draw' ? 'draw' : 'finished')
          : (parsedBoard?.phase === 'draw' || parsedBoard?.phase === 'finished' ? parsedBoard.phase : 'playing'),
        boardPhase: parsedBoard?.phase ?? 'playing',
        colorSwapped: !!parsedBoard?.colorSwapped,
        check: parsedBoard?.check ?? null,
        winner: parsedBoard?.winner ?? null,
        // La partida guarda el mazo como lista de cartas (deck.getAllCards()); se acepta
        // también la forma antigua { cards: [...] }. Antes el espectador veía siempre 0.
        deck: deckCards ? { cards: deckCards, remainingCards: deckCards.length } : null,
        capturedPieces: { white: [], black: [] },
        // Historial completo (con Reverse, Skip, +2 y rescates): el que comparten los
        // jugadores en su estado; si no viene, las filas guardadas en el servidor.
        moveHistory: Array.isArray(parsedBoard?.moveHistory)
          ? parsedBoard.moveHistory
          : (serverState.moves?.map(moveFromServerRow) || []),
        // Las jugadas ya no reenvían todas las filas de `moves`: el turno sale del estado.
        turnNumber: parsedBoard?.turnNumber ?? serverState.moves?.length ?? 0,
      };

      // Datos de la sala al día (estado, ganador) aunque el evento sea una jugada.
      setRoom((prev) => (prev ? { ...prev, ...serverState } : serverState));
      setGameState(displayState);
    } catch (err) {
      console.error('Error applying server state:', err);
    }
  };

  const historyLength = gameState?.moveHistory?.length ?? 0;
  useEffect(() => {
    const el = historyListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [historyLength]);

  if (loading) {
    return (
      <div className="spectate-page">
        <div className="loading-state">{t('spectate:connecting')}</div>
      </div>
    );
  }

  if (error || !room) {
    return (
      <div className="spectate-page">
        <div className="spectate-container">
          <BackButton to="/dashboard" />
          <div className="dashboard-error" role="alert">
            <span>{error || t('spectate:joinError')}</span>
          </div>
        </div>
      </div>
    );
  }

  const isFinished = gameState?.phase === 'finished' || gameState?.phase === 'draw';
  // Quién lleva cada ejército: el creador puede empezar con negras y cada Reverse
  // intercambia los ejércitos.
  const p1Name = room.player1Name;
  const p2Name = room.player2Name || t('game:header.waiting');
  const p1StartsWhite = String(room.player1Color || 'WHITE').toUpperCase() !== 'BLACK';
  const p1IsWhite = p1StartsWhite !== !!gameState?.colorSwapped;
  const whiteName = p1IsWhite ? p1Name : p2Name;
  const blackName = p1IsWhite ? p2Name : p1Name;

  // Ganador: el que registró el servidor (también en rendición) o el color ganador del estado.
  let winnerName: string | null = null;
  if (room.winnerId) {
    winnerName = room.winnerId === room.player1UserId || room.winnerId === room.player1Id ? p1Name : p2Name;
  } else if (gameState?.phase === 'finished' && (gameState?.winner === 'white' || gameState?.winner === 'black')) {
    winnerName = gameState.winner === 'white' ? whiteName : blackName;
  }
  const isDraw = isFinished && !winnerName;
  const endReason: 'resign' | 'king' | 'checkmate' | 'draw' = isDraw
    ? 'draw'
    : gameState?.boardPhase !== 'finished'
      ? 'resign'
      : 'king'; // el mate ya no termina la partida: se gana capturando el rey
  const moveHistory: any[] = gameState?.moveHistory ?? [];
  // Resaltar el último movimiento de pieza (las cartas especiales no tienen origen/destino).
  const lastRecord = [...moveHistory].reverse().find((m: any) => !isSpecialMove(m) && m.from);
  const lastMove = lastRecord ? parseLastMove(lastRecord.from, lastRecord.to) : null;
  const turnName = gameState?.currentPlayer === 'black' ? blackName : whiteName;

  return (
    <div className="spectate-page gp-embedded">
      <div className="gp-embedded-head">
        <BackButton to="/dashboard" />
        <div className="gp-embedded-badges">
          <span className="gp-mode-chip">
            <Eye size={16} weight="fill" /> {t('spectate:codeLabel', { code: room.roomCode })}
          </span>
          {spectatorCount > 0 && (
            <span className="gp-mode-chip"><Users size={16} weight="fill" /> {spectatorCount}</span>
          )}
          <span className={`gp-mode-chip gp-conn gp-conn--${connectionStatus}`}>
            <span className="gp-mode-dot" aria-hidden="true" />
            {connectionStatus === 'connected' ? t('spectate:connected') : connectionStatus === 'disconnected' ? t('spectate:disconnected') : t('spectate:connectingStatus')}
          </span>
        </div>
      </div>

      <div className="gp-stage">
        <section className="gp-board-col" aria-label={t('common:accessibility.board')}>
          <PlayerStrip
            position="top"
            name={blackName}
            color="black"
            active={!isFinished && gameState?.currentPlayer === 'black'}
            movesRemaining={gameState?.movesRemaining ?? 0}
          />
          <div className="gp-board-area">
            {gameState?.board && (
              <Board
                board={gameState.board}
                onSquareClick={() => {}}
                interactive={false}
                selectedPiece={null}
                validMoves={[]}
                playerColor="white"
                lastMove={lastMove}
              />
            )}
          </div>
          <PlayerStrip
            position="bottom"
            name={whiteName}
            color="white"
            active={!isFinished && gameState?.currentPlayer === 'white'}
            movesRemaining={gameState?.movesRemaining ?? 0}
          />
        </section>

        <aside className="gp-side">
          <div className={`gp-turn ${isFinished ? 'is-over' : ''}`} role="status" aria-live="polite">
            <span className="gp-turn-kicker">{isFinished ? t('spectate:gameOver') : t('spectate:turn')}</span>
            <span className="gp-turn-title">{isFinished ? t('spectate:gameOver') : turnName}</span>
          </div>

          <div className="gp-cards">
            <div className="gp-card-slot">
              <span className="gp-slot-label">{t('game:infoPanel.currentCard')}</span>
              <div className="gp-card-face">
                {gameState?.currentCard ? <CurrentCard card={gameState.currentCard} /> : <div className="gp-card-empty" aria-hidden="true" />}
              </div>
            </div>
            <div className="gp-card-slot">
              <span className="gp-slot-label">{t('game:infoPanel.deck')}</span>
              <div className="gp-card-face">
                <div className="draw-deck gp-deck disabled" aria-hidden="true">
                  <div className="draw-deck-inner">
                    <img src="/logo-mark.svg" alt="" className="draw-deck-logo" />
                  </div>
                  {gameState?.deck && <span className="gp-deck-count">{gameState.deck.remainingCards}</span>}
                </div>
              </div>
            </div>
          </div>

          {gameState?.check && (
            <div className="gp-chips"><span className="gp-chip gp-chip--danger">{t('spectate:check')}</span></div>
          )}

          <section className="gp-history" aria-label={t('spectate:moves')}>
            <div className="gp-history-head">
              <ClockCounterClockwise size={16} weight="bold" />
              <span>{t('spectate:moves')}</span>
              <span className="gp-history-count">{moveHistory.length}</span>
            </div>
            <ol className="gp-history-list" ref={historyListRef}>
              {moveHistory.length === 0 && <li className="gp-history-empty">{t('game:infoPanel.noMoves')}</li>}
              {moveHistory.map((move: any, i: number) => (
                <li key={i} className={`gp-history-item ${move.player === 'white' ? 'is-mine' : 'is-theirs'}${isSpecialMove(move) ? ' is-special' : ''}`}>
                  <span className="gp-history-n">{i + 1}</span>
                  <MoveEntry move={move} />
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>

      {/* Game over overlay */}
      {/* Fin de partida: quién ganó y cómo, y salir de la sala */}
      {isFinished && !endDismissed && (
        <div className="modal-overlay fade-in">
          <div className={`modal-card spectate-end ${isDraw ? '' : 'modal-win'}`} role="dialog" aria-modal="true" aria-labelledby="spectate-over-title">
            <span className={`spectate-end-badge ${isDraw ? 'is-draw' : 'is-win'}`} aria-hidden="true">
              {isDraw ? <Handshake weight="fill" /> : <Trophy weight="fill" />}
            </span>
            <span className="dsh-kicker spectate-end-kicker">{t('spectate:gameOver')}</span>
            <h2 className="modal-title" id="spectate-over-title">
              {isDraw ? t('spectate:drawTitle') : t('spectate:winnerTitle', { name: winnerName })}
            </h2>
            <p className="modal-text">{t(`spectate:endReason.${endReason}`)}</p>
            <div className="modal-actions">
              <button
                className="modal-btn modal-btn-secondary"
                onClick={() => { soundManager.play('button-click'); navigate(`/analysis/${room.id}`); }}
              >
                <ChartBar size={18} weight="fill" /> {t('spectate:viewAnalysis')}
              </button>
              <button
                className="modal-btn modal-btn-primary"
                onClick={() => { soundManager.play('button-click'); navigate(isAuthenticated ? '/dashboard' : '/'); }}
              >
                <House size={18} weight="fill" /> {t('spectate:leaveRoom')}
              </button>
            </div>
            <button
              type="button"
              className="spectate-end-stay"
              onClick={() => { soundManager.play('button-click'); setEndDismissed(true); }}
            >
              {t('spectate:viewFinalBoard')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
