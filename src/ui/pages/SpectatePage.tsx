import React, { useEffect, useState, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import { socketService } from '../../services/socketService';
import { Board } from '../components/Board';
import { CurrentCard } from '../components/CurrentCard';
import { GameManager } from '../../core/game-state';
import { soundManager } from '../../services/soundManager';
import { Eye, X } from '@phosphor-icons/react';
import BackButton from '../components/BackButton';

interface RoomData {
  id: string;
  roomCode: string;
  status: string;
  player1Name: string;
  player2Name: string | null;
  currentTurn: string;
  boardState: string;
  cardState: string;
  movesRemaining: number;
  turnStartedAt: string | null;
  moves: any[];
}

export const SpectatePage: React.FC = () => {
  const { t } = useTranslation();
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const [room, setRoom] = useState<RoomData | null>(null);
  const [gameState, setGameState] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [spectatorCount, setSpectatorCount] = useState(0);
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [showMoveHistory, setShowMoveHistory] = useState(false);
  const gameManagerRef = useRef<GameManager | null>(null);

  useEffect(() => {
    soundManager.init();
  }, []);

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
        setError('Partida no encontrada');
        setLoading(false);
        return;
      }

      const roomData = await res.json();

      if (roomData.status !== 'PLAYING') {
        setError('La partida no est en curso');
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

      // Connect socket
      socketService.connect(localStorage.getItem('accessToken') || undefined);
      setRoom(roomData);
    } catch (err: any) {
      setError('Error al unirse como espectador');
      setLoading(false);
    }
  };

  const applyServerState = (serverState: any) => {
    try {
      const parsedBoard = JSON.parse(serverState.boardState);
      const parsedCards = JSON.parse(serverState.cardState);

      const piecesObj: any = {};
      for (const [key, pieceData] of Object.entries(parsedBoard.pieces)) {
        const d = pieceData as any;
        piecesObj[key] = {
          type: d.type,
          color: d.color,
          hasMoved: d.hasMoved ?? false,
          position: d.position,
        };
      }

      const playersObj = new Map();
      playersObj.set('white', { color: 'white', savedWild: null });
      playersObj.set('black', { color: 'black', savedWild: null });

      let gm = gameManagerRef.current;
      if (!gm) {
        gm = new GameManager();
        gameManagerRef.current = gm;
      }

      // Create state object directly for display
      const displayState = {
        board: {
          pieces: new Map(Object.entries(piecesObj)),
        },
        players: playersObj,
        currentPlayer: serverState.currentTurn?.toLowerCase() || 'white',
        currentCard: parsedCards?.currentCard || null,
        movesRemaining: serverState.movesRemaining ?? 0,
        phase: serverState.status === 'FINISHED' ? 'finished' : 'playing',
        colorSwapped: false,
        check: null,
        winner: null,
        deck: parsedCards?.deck ? { cards: parsedCards.deck.cards || [], remainingCards: parsedCards.deck.cards?.length || 0 } : null,
        capturedPieces: { white: [], black: [] },
        moveHistory: serverState.moves?.map((m: any) => ({
          turnNumber: m.moveNumber,
          piece: m.pieceType || '?',
          from: m.from || '?',
          to: m.to,
          captured: m.captured,
          player: m.playerColor?.toLowerCase(),
        })) || [],
        turnNumber: serverState.moves?.length || 0,
      };

      setGameState(displayState);
    } catch (err) {
      console.error('Error applying server state:', err);
    }
  };

  if (loading) {
    return (
      <div className="spectate-page">
        <div className="loading-state">{t('spectate:loading', { defaultValue: 'Conectando como espectador...' })}</div>
      </div>
    );
  }

  if (error || !room) {
    return (
      <div className="spectate-page">
        <div className="spectate-container">
          <BackButton to="/dashboard" />
          <div className="dashboard-error" role="alert">
            <span>{error || 'No se pudo conectar como espectador'}</span>
          </div>
        </div>
      </div>
    );
  }

  const isFinished = gameState?.phase === 'finished';

  return (
    <div className="spectate-page">
      <div className="spectate-container">
        {/* Header */}
        <div className="spectate-header">
          <BackButton to="/dashboard" />
          <div className="spectate-badge">
            <Eye size={14} weight="fill" />
            Espectando — Cdigo: {room.roomCode}
            {spectatorCount > 0 && (
              <span className="spectator-count"><Eye size={14} weight="fill" /> {spectatorCount}</span>
            )}
          </div>
          <div className={`connection-status ${connectionStatus}`}>
            {connectionStatus === 'connected' ? 'Conectado' : connectionStatus === 'disconnected' ? 'Desconectado' : 'Conectando...'}
          </div>
        </div>

        {/* Player bars */}
        <div className="player-bars">
          <div className="player-bar player-bar-top">
            <span className="player-avatar" aria-hidden="true">{room.player2Name?.charAt(0) || '?'}</span>
            <span className="player-bar-name">{room.player2Name || 'Esperando rival...'}</span>
            {gameState?.currentPlayer === 'black' && <span className="player-bar-turn">Turno</span>}
          </div>

          {/* Board */}
          <div className="game-container">
            {gameState?.board && (
              <Board
                board={gameState.board}
                onSquareClick={() => {}}
                selectedPiece={null}
                validMoves={[]}
                playerColor="white"
                lastMove={null}
              />
            )}
          </div>

          <div className="player-bar player-bar-bottom">
            <span className="player-avatar" aria-hidden="true">{room.player1Name.charAt(0)}</span>
            <span className="player-bar-name">{room.player1Name}</span>
            {gameState?.currentPlayer === 'white' && <span className="player-bar-turn">Turno</span>}
          </div>
        </div>

        {/* Info panel */}
        <div className="info-panel">
          <div className="info-panel-actions">
            <CurrentCard card={gameState?.currentCard} />
          </div>

          <div className="info-panel-footer">
            <div className="compact-status">
              <div className="status-chip status-chip-turn">
                <span className={`turn-color-dot ${gameState?.currentPlayer === 'white' ? 'dot-white' : 'dot-black'}`} />
                <span>{gameState?.currentPlayer === 'white' ? t('common:colors.white') : t('common:colors.black')}</span>
              </div>
              {gameState?.check && (
                <div className="status-chip check">{t('game:check', { defaultValue: 'Jaque!' })}</div>
              )}
            </div>
          </div>

          {/* Move history */}
          {gameState?.moveHistory && gameState.moveHistory.length > 0 && (
            <div className="move-history-section">
              <button
                className="move-history-toggle"
                onClick={() => setShowMoveHistory(!showMoveHistory)}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <circle cx="12" cy="12" r="10"/>
                  <polyline points="12 6 12 12 16 14"/>
                </svg>
                Jugadas ({gameState.moveHistory.length})
              </button>
              {showMoveHistory && (
                <div className="move-history-list">
                  {gameState.moveHistory.slice(-20).map((move: any, i: number) => (
                    <div key={i} className="move-history-item">
                      <span className="move-number">{move.turnNumber}.</span>
                      <span className="move-piece">{move.piece}</span>
                      <span className="move-squares">{move.from}→{move.to}</span>
                      {move.captured && <span className="move-capture"><X size={14} weight="bold" /></span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Game over overlay */}
        {isFinished && (
          <div className="modal-overlay fade-in">
            <div className="modal-card">
              <img src="/logo-principal.svg" alt="" className="modal-logo" />
              <h2 className="modal-title">{t('game:gameOver', { defaultValue: 'Partida finalizada' })}</h2>
              <p className="modal-text">
                {gameState?.winner === 'white' ? `Ganan las blancas (${room.player1Name})` :
                 gameState?.winner === 'black' ? `Ganan las negras (${room.player2Name || '?'})` :
                 'La partida termin en empate'}
              </p>
              <button
                className="modal-btn modal-btn-primary"
                onClick={() => { soundManager.play('button-click'); navigate('/dashboard'); }}
              >
                {t('rankings:backToDashboard')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
