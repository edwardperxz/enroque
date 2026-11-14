import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { socketService } from '../../services/socketService';
import { Board } from '../components/Board';
import { CurrentCard } from '../components/CurrentCard';
import { PieceSvg } from '../components/PieceSvg';
import { PlayerStrip, materialOf } from '../components/PlayerStrip';
import { GameManager, GameState, MoveRecord, oppositeColor, PlayerColor } from '../../core/game-state';
import { TurnManager } from '../../game/turn-manager';
import { MoveValidator } from '../../chess/move-validator';
import { Position } from '../../core/position';
import { ChessBoard } from '../../core/board';
import { PieceFactory, PieceType } from '../../core/piece';
import { soundManager } from '../../services/soundManager';
import { recordAIResult } from '../../services/aiGameStore';
import { useAIPlayer } from '../../hooks/useAIPlayer';
import { Difficulty } from '../../ai/types';
import type { GameCard } from '../../cards/card';
import { GameChat } from '../components/GameChat';
import { LanguageToggle } from '../components/LanguageToggle';
import { SafeHTML } from '../components/SafeHTML';
import { ChartBar, Check, Copy, ShieldCheck, ArrowsClockwise, ClockCounterClockwise, CaretDown, ArrowCounterClockwise, X, List, ChatCircleDots, Question, SpeakerHigh, SpeakerSlash, Flag, Crown } from '@phosphor-icons/react';
import './game/game.css';
import { RoomData, getPieceLabel, PROMOTION_CHOICES, serializeGameState, parseSquare, describeCardEffect, translateReason, toServerEvent, moveFromServerRow } from './game-utils';
import { MoveEntry, isSpecialMove } from '../components/MoveEntry';

export const GamePage: React.FC = () => {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const userIdRef = useRef<string | undefined>(user?.id);
  userIdRef.current = user?.id;
  /** Momento en que este cliente hizo sonar su propia carta (para no repetirla con el eco del servidor). */
  const localCardSoundAt = useRef(0);
  const [room, setRoom] = useState<RoomData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [waitingForPlayer, setWaitingForPlayer] = useState(false);
  const [gameState, setGameState] = useState<any>(null);
  const [selectedPiece, setSelectedPiece] = useState<Position | null>(null);
  const [validMoves, setValidMoves] = useState<Position[]>([]);
  const [message, setMessage] = useState('');
  const [connectionStatus, setConnectionStatus] = useState<'connecting' | 'connected' | 'disconnected'>('connecting');
  const [isMyTurn, setIsMyTurn] = useState(false);
  const [copied, setCopied] = useState(false);
  // Arranca con el estado real del gestor de sonido (antes mostraba siempre "con sonido").
  const [muted, setMuted] = useState(() => soundManager.isMuted());
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnimating, setMenuAnimating] = useState(false);
  const [lastMove, setLastMove] = useState<{ from: Position; to: Position } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Position; to: Position } | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [showResignConfirm, setShowResignConfirm] = useState(false);
  const [showMoveHistory, setShowMoveHistory] = useState(true);
  const historyListRef = useRef<HTMLOListElement>(null);
  /** Tira horizontal de jugadas (vertical/móvil). */
  const moveStripRef = useRef<HTMLDivElement>(null);
  const [chatOpen, setChatOpen] = useState(false);
  /** Hoja del historial (móvil/tablet vertical, donde no cabe en columna). */
  const [historySheetOpen, setHistorySheetOpen] = useState(false);
  const [gameId, setGameId] = useState<string>('');
  /** Temporizador de turno (segundos restantes). null = sin lmite. */
  const [turnTimer, setTurnTimer] = useState<number | null>(null);
  /** Cómo terminó la partida (para el texto del aviso final). */
  const [endReason, setEndReason] = useState<'resign' | 'king' | 'checkmate' | null>(null);
  const TURN_TIME_LIMIT = 180; // 3 minutos por turno

  // AI mode state
  const [isVsAI, setIsVsAI] = useState(false);
  const [aiDifficulty, setAiDifficulty] = useState<Difficulty>('medium');
  const [_aiExecutingMove, setAiExecutingMove] = useState(false);
  const aiExecutingRef = useRef(false);
  const aiRef = useRef(false);
  const aiDifficultyRef = useRef<Difficulty>('medium');

  // Bloquear scroll del body cuando el menú móvil está abierto
  useEffect(() => {
    if (menuOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [menuOpen]);

  // Check navigation state for AI mode
  useEffect(() => {
    const state = location.state as any;
    if (state?.vsAI) {
      setIsVsAI(true);
      const diff = state.difficulty || 'medium';
      setAiDifficulty(diff);
      aiRef.current = true;
      aiDifficultyRef.current = diff;
    }
  }, [location.state]);

  // AI player hook
  const { getAIDecision: runAIMove, isThinking } = useAIPlayer(aiDifficulty);

  const playerName = user?.username || localStorage.getItem('playerName') || 'Jugador';
  /** Identifico mi rol en la sala: player1 = creador (eligi color primero), player2 = se uni. */
  const seatIsPlayer1 = room ? room.player1Name === playerName : true;
  /** Color determinado por la sala (fuente de verdad del servidor). Fallback a localStorage para primer render. */
  const seatColor: PlayerColor = (() => {
    const state = location.state as any;

    // 1. Para juegos AI, usar el color del estado de navegacin
    if (state?.vsAI && state?.playerColor) {
      return state.playerColor.toLowerCase() as PlayerColor;
    }

    // 2. Si ya tenemos la sala, usar el color almacenado en el servidor
    if (room) {
      const isPlayer1 = room.player1Name === playerName;
      const rawColor = isPlayer1 ? room.player1Color : room.player2Color;
      // Fallback: player1=WHITE, player2=BLACK si no hay color explcito
      const color = rawColor || (isPlayer1 ? 'WHITE' : 'BLACK');
      return color.toLowerCase() as PlayerColor;
    }

    // 3. Fallback para primer render (antes de cargar la sala): localStorage
    const multiplayerColor = localStorage.getItem('playerColor');
    if (multiplayerColor) {
      return multiplayerColor.toLowerCase() as PlayerColor;
    }

    // 4. Fallback de partida AI anterior
    const aiConfig = JSON.parse(localStorage.getItem('ai-game-config') || '{}');
    if (aiConfig.playerColor) {
      return aiConfig.playerColor.toLowerCase() as PlayerColor;
    }

    return 'white';
  })();
  const roomCode = localStorage.getItem('roomCode') || '';

  const myNameInRoom = room
    ? (seatIsPlayer1 ? room.player1Name : room.player2Name) || playerName
    : playerName;
  const opponentNameInRoom = isVsAI
    ? `${t('game:aiOpponent')} · ${t(`ai:difficulty.${aiDifficulty}`)}`
    : room
      ? (seatIsPlayer1 ? room.player2Name : room.player1Name) || t('game:header.waiting')
      : t('game:header.waiting');

  /** Color que manejo ahora mismo: se invierte con cada Reverse. */
  const colorFor = useCallback(
    (state: any): PlayerColor => (state?.colorSwapped ? oppositeColor(seatColor) : seatColor),
    [seatColor]
  );

  const turnManagerRef = useRef(new TurnManager());
  const gameManagerRef = useRef<GameManager | null>(null);
  const isMakingMoveRef = useRef(false);
  const executeAITurnRef = useRef<((state: GameState) => void) | null>(null);
  const lastAITurnNumberRef = useRef<number>(-1);

  const turnManager = turnManagerRef.current;

  useEffect(() => {
    if (!id) {
      navigate('/');
      return;
    }

    soundManager.init();

    // Check if this is an AI game from navigation state
    const state = location.state as any;
    const vsAI = state?.vsAI || false;

    if (vsAI) {
      setIsVsAI(true);
      const diff = state?.difficulty || 'medium';
      setAiDifficulty(diff);
      aiRef.current = true;
      aiDifficultyRef.current = diff;

      // For AI mode, skip socket and just initialize the game
      loadRoom(true);
      return;
    }

    socketService.connect(localStorage.getItem('accessToken') || undefined);

    socketService.on('game:state', handleGameStateUpdate);
    socketService.on('game:move', handleOpponentMove);
    socketService.on('game:play-card', handleCardPlayed);
    socketService.on('player:joined', handlePlayerJoined);
    const onConnected = () => {
      setConnectionStatus('connected');
      setSyncing(false);
      // Tras una reconexión el servidor ya no nos tiene en la sala de la partida
      socketService.joinGame(id);
    };
    const onDisconnected = () => {
      setConnectionStatus('disconnected');
      setSyncing(true);
    };
    socketService.on('connected', onConnected);
    socketService.on('disconnected', onDisconnected);
    // El socket de la sesión puede estar ya abierto (no llegará un 'connected' nuevo)
    if (socketService.isConnected()) setConnectionStatus('connected');

    socketService.joinGame(id);
    loadRoom(false);

    return () => {
      socketService.off('game:state', handleGameStateUpdate);
      socketService.off('game:move', handleOpponentMove);
      socketService.off('game:play-card', handleCardPlayed);
      socketService.off('player:joined', handlePlayerJoined);
      socketService.off('connected', onConnected);
      socketService.off('disconnected', onDisconnected);
      socketService.leaveGame(id!);
    };
  }, [id]);

  /** Ref para evitar enviar timeout mltiples veces por el mismo turno. */
  const timeoutSentRef = useRef(false);
  /** Ref para evitar sonar la advertencia de timer mltiples veces por turno. */
  const timerWarningSentRef = useRef(false);

  // ============================================
  // AI MODE — localStorage persistence
  // ============================================
  const AI_GAME_KEY = (gameId: string) => `enroque-ai-game-${gameId}`;

  /** Serializa el estado completo para localStorage */
  const serializeAIGame = useCallback((state: any, difficulty: string, playerColor: string) => {
    const piecesObj: any = {};
    for (const [key, piece] of state.board.pieces) {
      piecesObj[key] = {
        type: piece.type,
        color: piece.color,
        hasMoved: piece.hasMoved,
        position: piece.position
      };
    }
    const playersObj: any = {};
    for (const [color, player] of state.players) {
      playersObj[color] = {
        color: player.color,
        savedWild: player.savedWild
      };
    }
    const capturedObj: any = { white: [], black: [] };
    for (const c of ['white', 'black'] as const) {
      const caps = state.captureTracker.getCapturedPieces(c);
      capturedObj[c] = caps.map((p: any) => ({
        type: p.type, color: p.color, originalColor: p.originalColor,
        hasMoved: p.hasMoved, position: p.position
      }));
    }
    return JSON.stringify({
      board: { pieces: piecesObj },
      currentPlayer: state.currentPlayer,
      phase: state.phase,
      movesRemaining: state.movesRemaining,
      turnNumber: state.turnNumber,
      winner: state.winner,
      currentCard: state.currentCard,
      kingCaptureState: state.kingCaptureState,
      enPassant: state.enPassant,
      check: state.check,
      colorSwapped: state.colorSwapped,
      players: playersObj,
      capturedPieces: capturedObj,
      deck: {
        cards: state.deck.getAllCards(),
        discardPile: state.deck.getDiscardPile()
      },
      moveHistory: state.moveHistory,
      difficulty,
      playerColor,
      savedAt: Date.now()
    });
  }, []);

  /** Carga un juego AI desde localStorage o crea uno nuevo */
  const loadAIGame = useCallback((gameId: string, config: any) => {
    const saved = localStorage.getItem(AI_GAME_KEY(gameId));
    const gm = new GameManager();

    if (saved) {
      try {
        const data = JSON.parse(saved);
        const state = gm.getState();

        // Reconstruct board — clear default pieces first to avoid duplication
        if (data.board?.pieces) {
          state.board.pieces.clear();
          for (const [key, pd] of Object.entries(data.board.pieces)) {
            const p = pd as any;
            if (p.position) {
              const piece = PieceFactory.create(p.type, p.color, p.position);
              piece.hasMoved = p.hasMoved || false;
              piece.originalColor = p.originalColor || p.color;
              state.board.pieces.set(key, piece);
            }
          }
        }

        state.currentPlayer = data.currentPlayer || 'white';
        state.phase = data.phase || 'playing';
        state.movesRemaining = data.movesRemaining || 0;
        state.turnNumber = data.turnNumber || 1;
        state.winner = data.winner || null;
        state.currentCard = data.currentCard || null;
        state.kingCaptureState = data.kingCaptureState || null;
        state.enPassant = data.enPassant || null;
        state.check = data.check || null;
        state.colorSwapped = data.colorSwapped || false;
        state.moveHistory = data.moveHistory || [];

        // Players
        if (data.players) {
          for (const [color, pd] of Object.entries(data.players)) {
            const p = pd as any;
            const player = state.players.get(color as any);
            if (player) {
              player.savedWild = p.savedWild || null;
            }
          }
        }

        // Capture tracker
        if (data.capturedPieces) {
          for (const c of ['white', 'black'] as const) {
            state.captureTracker.clear(c);
            const pieces = data.capturedPieces[c];
            if (Array.isArray(pieces)) {
              for (const pd of pieces) {
                const pos = pd.position || { file: 'a', rank: 1 };
                const piece = PieceFactory.create(pd.type, pd.color, pos);
                piece.hasMoved = pd.hasMoved || false;
                piece.originalColor = pd.originalColor || pd.color;
                piece.position = null;
                state.captureTracker.addCapturedPiece(piece);
              }
            }
          }
        }

        // Deck
        if (data.deck?.cards) {
          state.deck.setCards(data.deck.cards);
        }
        if (data.deck?.discardPile) {
          state.deck.setDiscardPile(data.deck.discardPile);
        }

        // Apply config
        const difficulty = data.difficulty || config?.difficulty || 'medium';
        const playerColor = data.playerColor || config?.playerColor || 'white';
        setAiDifficulty(difficulty);
        aiDifficultyRef.current = difficulty;
        localStorage.setItem('ai-game-config', JSON.stringify({ difficulty, playerColor, isVSMode: true }));

        setGameState({ ...state });
        gameManagerRef.current = gm;
        setIsMyTurn(state.currentPlayer === colorFor(state) && state.phase === 'playing');
        return;
      } catch (e) {
        console.warn('[AI] Failed to load saved game, creating new one:', e);
      }
    }

    // New game
    const state = gm.getState();
    gameManagerRef.current = gm;
    setGameState(state);
    setIsMyTurn(state.currentPlayer === colorFor(state));
  }, [colorFor, AI_GAME_KEY]);

  /** Guarda el estado actual en localStorage */
  const saveAIGame = useCallback((state: any) => {
    if (!isVsAI || !gameId) return;
    const config = JSON.parse(localStorage.getItem('ai-game-config') || '{}');
    try {
      localStorage.setItem(AI_GAME_KEY(gameId), serializeAIGame(state, config.difficulty, config.playerColor));
    } catch (e) {
      console.warn('[AI] Failed to save game:', e);
    }
  }, [isVsAI, gameId, serializeAIGame, AI_GAME_KEY]);
  // ============================================
  // Flujo por turno:
  //   1. startTurn() → saca carta, da movimientos
  //   2. minimax → decide movimientos
  //   3. makeMove() × N → ejecuta con delays
  //   4. endTurn()   → pasa al humano
  //   5. startTurn() → saca carta para el humano
  //   6. espera input del usuario

  /** Ejecuta un turno completo de la IA y pasa al humano. */
  const executeFullAITurn = useCallback(async (state: GameState) => {
    console.log('>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>');
    console.log('[AI EXEC] INICIO executeFullAITurn');
    console.log('[AI EXEC] currentPlayer:', state.currentPlayer);
    console.log('[AI EXEC] movesRemaining:', state.movesRemaining);
    console.log('[AI EXEC] turnNumber:', state.turnNumber);
    console.log('>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>>');

    // Verificar que SIGA siendo turno de la IA ANTES de continuar
    // Leer el estado ACTUAL del GameManager, no el estado pasado como parámetro
    const currentState = gameManagerRef.current?.getState();
    if (!currentState) {
      console.log('[AI EXEC] ❌ ABORT: No se pudo obtener el estado actual');
      aiExecutingRef.current = false;
      setAiExecutingMove(false);
      return;
    }

    const currentHumanColor = colorFor(currentState);
    const currentAiColor = oppositeColor(currentHumanColor);
    if (currentState.currentPlayer !== currentAiColor) {
      console.log('[AI EXEC] ❌ ABORT: Ya no es turno de la IA');
      console.log('[AI EXEC]   currentPlayer:', currentState.currentPlayer);
      console.log('[AI EXEC]   aiColor:', currentAiColor);
      aiExecutingRef.current = false;
      setAiExecutingMove(false);
      return;
    }

    // Bloquear turnos del humano mientras la IA ejecuta
    setIsMyTurn(false);

    aiExecutingRef.current = true;
    setAiExecutingMove(true);

    const turnMgr = turnManagerRef.current;
    // SIEMPRE usar el estado más reciente del GameManager
    const getLatestState = () => gameManagerRef.current?.getState();
    let gs = getLatestState() || state;

    try {
      // Delay antes de que la IA saque carta (pausa entre turnos)
      await new Promise(r => setTimeout(r, 1500));

      // --- PASO 1: Sacar carta para la IA ---
      // Actualizar gs con el estado más reciente antes de operar
      gs = getLatestState() || gs;
      console.log('[AI EXEC] PASO 1: Estado actualizado');
      console.log('[AI EXEC]   currentPlayer:', gs.currentPlayer);
      console.log('[AI EXEC]   movesRemaining:', gs.movesRemaining);

      if (gs.movesRemaining === 0 || !gs.currentCard) {
        const drawResult = turnMgr.startTurn(gs);

        if (drawResult.skipped) {
          setMessage(translateReason(t, drawResult.reason) || t('game:effects.aiSkips'));
          setGameState({ ...gs });
          saveAIGame(gs);
          return;
        }
        setMessage(describeCardEffect(t, drawResult.effect, drawResult.card) || translateReason(t, drawResult.reason) || '');
        soundManager.playCard(drawResult.card?.type);
        setGameState({ ...gs });
        saveAIGame(gs);

        // Si la carta es Skip o +2, endTurn ya se llam internamente.
        if (drawResult.card && (drawResult.card.type === 'skip' || drawResult.card.type === 'draw-two')) {
          setMessage(describeCardEffect(t, drawResult.effect, drawResult.card) || '');
          setGameState({ ...gs });
          saveAIGame(gs);
          return;
        }

        await new Promise(r => setTimeout(r, 800));
      } else if (gs.currentCard?.type === 'reverse' && gs.movesRemaining > 0) {
        // IA ya tiene movimientos de Reverse — jugar directamente
      }

      // --- PASO 2: Obtener decisin de la IA ---
      // Actualizar gs con el estado más reciente antes de operar
      gs = getLatestState() || gs;
      console.log('[AI EXEC] PASO 2: Estado actualizado');
      console.log('[AI EXEC]   currentPlayer:', gs.currentPlayer);
      console.log('[AI EXEC]   movesRemaining:', gs.movesRemaining);

      const decision = await runAIMove(gs);

      // Rescate de rey?
      if (decision.shouldRescueKing) {
        const rescueResult = turnMgr.attemptKingRescue(gs);
        if (rescueResult.success) {
          setMessage(translateReason(t, rescueResult.reason));
          soundManager.play('wild-apply');
          setGameState({ ...gs });
          // Despus del rescate, turno pasa al atacante (IA de nuevo)
          // Pero ya acabamos de terminar el turno del humano, as que la IA
          // necesita su propio startTurn.
          const aiResult = turnMgr.startTurn(gs);
          if (!aiResult.skipped) {
            setMessage(`${translateReason(t, rescueResult.reason)} → ${describeCardEffect(t, aiResult.effect, aiResult.card) || translateReason(t, aiResult.reason)}`);
          }
          setGameState({ ...gs });
          saveAIGame(gs);
        }
        return;
      }

      // Sin movimientos legales?
      // Actualizar gs con el estado más reciente antes de operar
      gs = getLatestState() || gs;
      console.log('[AI EXEC] Verificando movimientos legales');
      console.log('[AI EXEC]   currentPlayer:', gs.currentPlayer);
      console.log('[AI EXEC]   movesRemaining:', gs.movesRemaining);

      if (decision.moves.length === 0) {
        turnMgr.endTurn(gs);
        setGameState({ ...gs });
        saveAIGame(gs);
        // Pasar al humano
        const humanResult = turnMgr.startTurn(gs);
        if (!humanResult.skipped) {
          setMessage(describeCardEffect(t, humanResult.effect, humanResult.card) || translateReason(t, humanResult.reason) || '');
          soundManager.playCard(humanResult.card?.type);
        } else {
          setMessage(t('game:effects.aiNoMoves') + ' ' + translateReason(t, humanResult.reason));
        }
        setGameState({ ...gs });
        saveAIGame(gs);
        return;
      }

      // --- PASO 3: Ejecutar movimientos con delays ---
      // Actualizar gs con el estado más reciente antes de operar
      gs = getLatestState() || gs;
      console.log('[AI EXEC] PASO 3: Estado actualizado');
      console.log('[AI EXEC]   currentPlayer:', gs.currentPlayer);
      console.log('[AI EXEC]   movesRemaining:', gs.movesRemaining);
      console.log('[AI EXEC]   Ejecutando', decision.moves.length, 'movimientos');

      for (let i = 0; i < decision.moves.length; i++) {
        const aiMove = decision.moves[i];
        const from = parseSquare(aiMove.from);
        const to = parseSquare(aiMove.to);
        if (!from || !to) continue;

        const moveResult = turnMgr.makeMove(gs, from, to, 'queen');

        setLastMove({ from, to });

        // Sonidos y mensajes
        if (moveResult.captured) {
          soundManager.play('capture');
          if (moveResult.captured.type === 'king') {
            soundManager.play('king-capture');
          }
          setMessage(t('game:capture', { piece: getPieceLabel(t, (aiMove.pieceType as PieceType) || 'pawn'), captured: getPieceLabel(t, moveResult.captured.type) }));
        } else {
          soundManager.play('move');
          setMessage('');
        }

        if (moveResult.checkmate) {
          setMessage(t('game:checkmateWinner', { color: t(`game:${gs.winner === 'white' ? 'white' : 'black'}`) }));
          setGameState({ ...gs });
          saveAIGame(gs);
          // Partida terminada, no pasar al humano
          return;
        }
        if (moveResult.check) {
          setMessage(t('game:check'));
          soundManager.play('check');
        } else if (moveResult.promoted) {
          setMessage(`${t('game:promotion')} ${getPieceLabel(t, moveResult.promoted)}`);
        }

        setGameState({ ...gs });
        saveAIGame(gs);

        // Delay entre movimientos
        if (i < decision.moves.length - 1) {
          await new Promise(r => setTimeout(r, decision.moves.length <= 2 ? 1200 : 900));
        } else {
          await new Promise(r => setTimeout(r, 800));
        }
      }

      // --- PASO 4: Terminar turno de la IA ---
      // Verificar el estado ACTUAL del GameManager antes de endTurn
      const stateBeforeEndTurn = gameManagerRef.current?.getState();
      if (!stateBeforeEndTurn) {
        console.log('[AI EXEC] ❌ ERROR: No se pudo obtener el estado antes de endTurn');
      } else {
        const aiColorFinal = oppositeColor(colorFor(stateBeforeEndTurn));
        console.log('[AI EXEC] PASO 4: Verificando antes de endTurn');
        console.log('[AI EXEC]   currentPlayer:', stateBeforeEndTurn.currentPlayer);
        console.log('[AI EXEC]   aiColor:', aiColorFinal);
        console.log('[AI EXEC]   movesRemaining:', stateBeforeEndTurn.movesRemaining);
        console.log('[AI EXEC]   phase:', stateBeforeEndTurn.phase);

        // SOLO llamar a endTurn si es turno de la IA
        if (stateBeforeEndTurn.currentPlayer === aiColorFinal && stateBeforeEndTurn.phase === 'playing') {
          console.log('[AI EXEC]   ✅ Llamando endTurn (es turno de la IA)');
          turnMgr.endTurn(stateBeforeEndTurn);
          console.log('[AI EXEC]   Después de endTurn:');
          console.log('[AI EXEC]     currentPlayer:', stateBeforeEndTurn.currentPlayer);
          console.log('[AI EXEC]     movesRemaining:', stateBeforeEndTurn.movesRemaining);
        } else {
          console.log('[AI EXEC]   ❌ SKIP endTurn (no es turno de la IA o fase incorrecta)');
        }
      }

      // --- PASO 5: Pasar al humano ---
      setGameState({ ...gs });
      saveAIGame(gs);
      const humanTurn = gs.currentPlayer === colorFor(gs) && gs.phase === 'playing';
      console.log('[AI EXEC] PASO 5: Estado final');
      console.log('[AI EXEC]   currentPlayer:', gs.currentPlayer);
      console.log('[AI EXEC]   colorFor (humano):', colorFor(gs));
      console.log('[AI EXEC]   humanTurn:', humanTurn);
      console.log('[AI EXEC]   phase:', gs.phase);
      console.log('<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<');
      console.log('[AI EXEC] FIN executeFullAITurn');
      console.log('<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<<');
      setIsMyTurn(humanTurn);
    } catch (error) {
      console.error('[AI EXEC] *** ERROR:', error);
    } finally {
      aiExecutingRef.current = false;
      setAiExecutingMove(false);
    }
  }, [runAIMove, saveAIGame, colorFor, t]);

  // Mantener el ref actualizado con la función más reciente
  useEffect(() => {
    executeAITurnRef.current = executeFullAITurn;
  }, [executeFullAITurn]);

  // Trigger: cuando es turno de la IA y no hay un turno en progreso
  useEffect(() => {
    // Solo en partidas contra la IA: sin esto, en partidas online cada cliente jugaba con la
    // IA el turno del rival en local y se desincronizaba del servidor.
    if (!aiRef.current) return;
    const latestState = gameManagerRef.current?.getState();
    if (!latestState) return;

    const humanColor = colorFor(latestState);
    const aiColor = oppositeColor(humanColor);

    console.log('════════════════════════════════════════');
    console.log('[AI TRIGGER] Verificando si debe ejecutar...');
    console.log('[AI TRIGGER] currentPlayer:', latestState.currentPlayer);
    console.log('[AI TRIGGER] humanColor:', humanColor, '| aiColor:', aiColor);
    console.log('[AI TRIGGER] phase:', latestState.phase);
    console.log('[AI TRIGGER] movesRemaining:', latestState.movesRemaining);
    console.log('[AI TRIGGER] turnNumber:', latestState.turnNumber);
    console.log('[AI TRIGGER] lastAITurnNumber:', lastAITurnNumberRef.current);
    console.log('[AI TRIGGER] aiExecuting:', aiExecutingRef.current);

    // Verificar que el estado de React esté sincronizado con el GameManager
    if (gameState?.currentPlayer !== latestState.currentPlayer) {
      console.log('[AI TRIGGER] ❌ SKIP - Estado desincronizado');
      console.log('[AI TRIGGER]   React currentPlayer:', gameState?.currentPlayer);
      console.log('[AI TRIGGER]   GameManager currentPlayer:', latestState.currentPlayer);
      console.log('════════════════════════════════════════');
      return;
    }

    // No ejecutar si la IA ya está en medio de un turno
    if (aiExecutingRef.current) {
      console.log('[AI TRIGGER] ❌ SKIP - IA ya está ejecutando');
      console.log('════════════════════════════════════════');
      return;
    }

    // La IA SOLO debe jugar si:
    // 1. Es turno de la IA (currentPlayer === aiColor)
    // 2. La fase es 'playing'
    // 3. No hay movimientos pendientes
    // 4. No ha jugado ya en este turno
    if (latestState.currentPlayer !== aiColor) {
      console.log('[AI TRIGGER] ❌ SKIP - No es turno de la IA');
      console.log('════════════════════════════════════════');
      return;
    }
    if (latestState.phase !== 'playing') {
      console.log('[AI TRIGGER] ❌ SKIP - Fase no es playing');
      console.log('════════════════════════════════════════');
      return;
    }
    if (latestState.movesRemaining > 0) {
      console.log('[AI TRIGGER] ❌ SKIP - Hay movimientos pendientes');
      console.log('════════════════════════════════════════');
      return;
    }
    if (lastAITurnNumberRef.current === latestState.turnNumber) {
      console.log('[AI TRIGGER] ❌ SKIP - IA ya jugó en este turno');
      console.log('════════════════════════════════════════');
      return;
    }

    console.log('[AI TRIGGER] ✅ EJECUTANDO turno de la IA');
    console.log('════════════════════════════════════════');

    // Marcar que la IA va a jugar en este turno (ANTES de ejecutar para evitar race conditions)
    lastAITurnNumberRef.current = latestState.turnNumber;
    aiExecutingRef.current = true; // Establecer aquí para evitar ejecuciones múltiples

    // Ejecutar el turno de la IA usando el ref para evitar re-ejecuciones
    if (executeAITurnRef.current) {
      executeAITurnRef.current(latestState);
    }
  }, [gameState?.currentPlayer, gameState?.phase, seatColor, colorFor, gameState]);

  // Trigger: cuando el rey de la IA fue capturado (fase king-captured)
  useEffect(() => {
    if (!aiRef.current) return;
    if (!gameState) return;
    if (gameState.phase !== 'king-captured') return;
    if (aiExecutingRef.current) return;

    const latestState = gameManagerRef.current?.getState();
    if (!latestState) return;
    if (!latestState.kingCaptureState) return;

    const capturedKingColor = latestState.kingCaptureState.capturedKing.color;
    const aiColor = oppositeColor(colorFor(latestState));

    // Es el rey de la IA el capturado?
    if (capturedKingColor !== aiColor) return;


    aiExecutingRef.current = true;
    setAiExecutingMove(true);

    // Pequeo delay para que se vea la captura
    setTimeout(async () => {
      try {
        const turnMgr = turnManagerRef.current;
        // Operar directamente sobre el estado del GameManager
        const gs = gameManagerRef.current!.getState();

        // Verificar si la IA tiene wild guardado
        const player = gs.players.get(capturedKingColor);
        if (!player?.savedWild) {
          aiExecutingRef.current = false;
          setAiExecutingMove(false);
          // Game over - la IA perdi porque no tiene wild
          turnMgr.attemptKingRescue(gs);
          setGameState({ ...gs });
          saveAIGame(gs);
          return;
        }

        const rescueResult = turnMgr.attemptKingRescue(gs);

        if (rescueResult.success) {
          setMessage(translateReason(t, rescueResult.reason));
          soundManager.play('wild-apply');
          setGameState({ ...gs });
          saveAIGame(gs);

          // Despus del rescate, turno pasa al atacante (humano)
          // La IA gast su turno en el rescate, as que el humano saca carta
          const humanResult = turnMgr.startTurn(gs);
          if (!humanResult.skipped) {
            setMessage(`${translateReason(t, rescueResult.reason)} → ${describeCardEffect(t, humanResult.effect, humanResult.card) || translateReason(t, humanResult.reason) || ''}`);
            soundManager.playCard(humanResult.card?.type);
          }
          setGameState({ ...gs });
          saveAIGame(gs);
        } else {
          setGameState({ ...gs });
        }
      } catch (error) {
        console.error('[AI RESCUE] *** ERROR:', error);
      } finally {
        aiExecutingRef.current = false;
        setAiExecutingMove(false);
      }
    }, 1000);
  }, [gameState?.phase, gameState?.kingCaptureState, saveAIGame, colorFor, t]);

  // Sonido de tablas cuando la partida termina en empate
  useEffect(() => {
    if (gameState?.phase === 'draw') {
      soundManager.play('draw');
      // Contra la IA: la partida queda solo en este dispositivo para el análisis.
      if (isVsAI && gameId) {
        saveAIGame(gameState);
        recordAIResult(gameId, 'draw');
      }
    }
  }, [gameState?.phase]);

  // Sonido de victoria/derrota cuando termina la partida
  const prevPhaseRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (gameState?.phase === 'finished' && prevPhaseRef.current !== 'finished') {
      const won = !!gameState && gameState?.winner === colorFor(gameState);
      soundManager.play(won ? 'victory' : 'defeat');
      if (isVsAI && gameId && gameState) {
        saveAIGame(gameState);
        recordAIResult(gameId, won ? 'win' : 'loss');
      }
    }
    prevPhaseRef.current = gameState?.phase;
  }, [gameState?.phase, gameState?.winner, colorFor]);

  // Temporizador de turno: controlado por el servidor via turnStartedAt.
  // El cliente calcula el tiempo restante desde el timestamp del servidor
  // y hace countdown local para actualizacin suave.
  useEffect(() => {
    // Contra la IA no hay límite de turno (el servidor es quien lo aplica en
    // multijugador): un reloj que llega a 0 sin consecuencias solo confunde.
    if (!gameState || gameState.phase !== 'playing' || waitingForPlayer || isVsAI) {
      setTurnTimer(null);
      return;
    }

    const myColor = colorFor(gameState);
    // El reloj corre en los dos turnos: el rival también ve su cuenta atrás y, si
    // abandona o se le cae la conexión, este cliente avisa al servidor al llegar a 0
    // (antes solo avisaba el jugador del turno y la partida se quedaba atascada).
    const turnColor = gameState.currentPlayer as PlayerColor;
    const isMine = turnColor === myColor;

    // Resetear la marca de timeout cuando cambia el turno
    timeoutSentRef.current = false;
    timerWarningSentRef.current = false;

    // Calcular tiempo restante desde el timestamp del servidor
    const calcRemaining = (): number => {
      const turnStartedAt = room?.turnStartedAt;
      if (!turnStartedAt) return TURN_TIME_LIMIT;
      const elapsed = Math.floor((Date.now() - new Date(turnStartedAt).getTime()) / 1000);
      return Math.max(0, TURN_TIME_LIMIT - elapsed);
    };

    setTurnTimer(calcRemaining());

    const interval = setInterval(() => {
      setTurnTimer(prev => {
        if (prev === null || prev <= 0) return null;
        if (prev <= 10 && isMine && !timerWarningSentRef.current) {
          // Advertencia cuando quedan 10 segundos o menos
          timerWarningSentRef.current = true;
          soundManager.play('timer-warning');
        }
        if (prev <= 1) {
          if (isMine) setMessage(t('game:timeout'));
          // Notificar al servidor SOLO una vez por turno (el servidor comprueba el tiempo)
          if (!timeoutSentRef.current && id && !isVsAI) {
            timeoutSentRef.current = true;
            socketService.sendTurnTimeout(id, turnColor.toUpperCase());
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [gameState?.turnNumber, gameState?.currentPlayer, gameState?.phase, room?.turnStartedAt, colorFor, waitingForPlayer, id, isVsAI]);

  const applyServerState = useCallback((serverState: any) => {
    try {
      const gm = gameManagerRef.current || new GameManager();
      const currentState = gm.getState();

      if (typeof serverState.boardState === 'string') {
        try {
          const parsedFullState = JSON.parse(serverState.boardState);

          if (parsedFullState.board) {
            currentState.board = reconstructBoard(parsedFullState.board);
          } else if (parsedFullState.pieces) {
            currentState.board = reconstructBoard(parsedFullState);
          }

          if (parsedFullState.players) {
            for (const [color, playerData] of Object.entries(parsedFullState.players as any)) {
              const pd = playerData as any;
              const player = currentState.players.get(color as any);
              if (player) {
                player.savedWild = pd.savedWild || null;
              }
            }
          }

          if (parsedFullState.currentCard !== undefined) {
            currentState.currentCard = parsedFullState.currentCard;
          }

          if (parsedFullState.capturedPieces) {
            for (const color of ['white', 'black'] as const) {
              const pieces = (parsedFullState.capturedPieces as any)[color];
              if (Array.isArray(pieces)) {
                currentState.captureTracker.clear(color);
                for (const pd of pieces) {
                  const pos = pd.position || { file: 'a', rank: 1 };
                  const piece = PieceFactory.create(pd.type, pd.color, pos);
                  piece.hasMoved = pd.hasMoved || false;
                  piece.originalColor = pd.originalColor || pd.color;
                  piece.position = null;
                  currentState.captureTracker.addCapturedPiece(piece);
                }
              }
            }
          }

          if (parsedFullState.deck) {
            if (parsedFullState.deck.cards) {
              currentState.deck.setCards(parsedFullState.deck.cards);
            }
            if (parsedFullState.deck.discardPile) {
              currentState.deck.setDiscardPile(parsedFullState.deck.discardPile);
            }
          }

          if (parsedFullState.kingCaptureState !== undefined) {
            currentState.kingCaptureState = parsedFullState.kingCaptureState;
          }

          if (parsedFullState.enPassant !== undefined) {
            currentState.enPassant = parsedFullState.enPassant;
          }

          if (parsedFullState.check !== undefined) {
            currentState.check = parsedFullState.check;
          }

          if (parsedFullState.winner !== undefined) {
            currentState.winner = parsedFullState.winner;
          }

          if (parsedFullState.phase) {
            currentState.phase = parsedFullState.phase;
          } else if (serverState.status === 'PLAYING') {
            currentState.phase = 'playing';
          }

          if (parsedFullState.turnNumber !== undefined) {
            currentState.turnNumber = parsedFullState.turnNumber;
          }

          // Historial de jugadas de ambos jugadores (antes solo se veían las propias).
          if (Array.isArray(parsedFullState.moveHistory)) {
            currentState.moveHistory = parsedFullState.moveHistory;
          } else if (Array.isArray(serverState.moves) && serverState.moves.length > 0) {
            currentState.moveHistory = serverState.moves.map((m: any) => moveFromServerRow(m) as unknown as MoveRecord);
          }

          // Qui n manda sobre cada ejrcito tras los Reverse jugados.
          currentState.colorSwapped = !!parsedFullState.colorSwapped;
        } catch (parseError) {
          const parsedBoard = JSON.parse(serverState.boardState);
          currentState.board = reconstructBoard(parsedBoard);
        }

        currentState.currentPlayer = serverState.currentTurn?.toLowerCase() || 'white';
        currentState.movesRemaining = serverState.movesRemaining || 0;

        if (serverState.cardState) {
          try {
            const cardState = JSON.parse(serverState.cardState);
            if (cardState.currentCard && !currentState.currentCard) {
              currentState.currentCard = cardState.currentCard;
            }
          } catch {
            // cardState corrupto: se conserva la carta local
          }
        }
      }

      currentState.currentPlayer = serverState.currentTurn?.toLowerCase() || currentState.currentPlayer;
      currentState.movesRemaining = serverState.movesRemaining !== undefined ? serverState.movesRemaining : currentState.movesRemaining;

      // Partida cerrada por el servidor (rendición, o fin que notificó el rival):
      // el estado del tablero puede seguir en «playing», así que manda el servidor.
      if (serverState.status === 'FINISHED' && currentState.phase !== 'finished' && currentState.phase !== 'draw') {
        currentState.movesRemaining = 0;
        if (serverState.winnerId) {
          const mySeatIs1 = serverState.player1Name
            ? serverState.player1Name === playerName
            : true;
          const winnerSeatIs1 = serverState.winnerId === serverState.player1UserId || serverState.winnerId === serverState.player1Id;
          const me = colorFor(currentState);
          currentState.winner = mySeatIs1 === winnerSeatIs1 ? me : oppositeColor(me);
          currentState.phase = 'finished';
          setEndReason('resign');
        } else {
          currentState.phase = 'draw';
        }
      }

      // Datos de la sala al día (inicio del turno para el reloj, estado, ganador)
      // también cuando el aviso es una jugada o una carta.
      if (serverState.id) setRoom((prev) => (prev ? { ...prev, ...serverState } : serverState));

      gameManagerRef.current = gm;
      setGameState({ ...currentState });
      setIsMyTurn(currentState.currentPlayer === colorFor(currentState));
    } catch (error) {
      console.error('[GamePage] Error al aplicar estado del servidor:', error);
    }
  }, [colorFor, playerName]);

  const reconstructBoard = useCallback((boardData: any) => {
    const board = new ChessBoard();

    if (boardData.pieces) {
      if (typeof boardData.pieces === 'object' && !Array.isArray(boardData.pieces)) {
        for (const [key, pieceData] of Object.entries(boardData.pieces)) {
          const pd = pieceData as any;
          let file: string;
          let rank: number;

          if (key.includes('-')) {
            const [f, r] = key.split('-');
            file = f;
            rank = parseInt(r);
          } else {
            file = key.charAt(0);
            rank = parseInt(key.substring(1));
          }

          const pos = pd.position || { file, rank };

          if (!isNaN(rank) && file) {
            const piece = PieceFactory.create(pd.type, pd.color, { file: pos.file, rank: pos.rank });
            piece.hasMoved = pd.hasMoved || false;
            piece.position = { file: pos.file, rank: pos.rank };
            board.pieces.set(`${pos.file}-${pos.rank}`, piece);
          }
        }
      }
    }

    return board;
  }, []);

  const handleGameStateUpdate = useCallback((data: any) => {
    if (data.state) {
      setRoom(prev => prev ? { ...prev, ...data.state } : data.state);
      setWaitingForPlayer(!data.state.player2Id);

      if (data.state.status === 'PLAYING' || data.state.boardState) {
        applyServerState(data.state);
      }
    }
  }, [applyServerState]);

  const handleOpponentMove = useCallback((data: any) => {
    if (data.state) {
      applyServerState(data.state);
      // El servidor reenvía la jugada también a quien la hizo: solo suena la del rival.
      if (!data.move?.userId || data.move.userId !== userIdRef.current) {
        const captured = String(data.move?.captured || '').toLowerCase();
        soundManager.play(captured ? 'capture' : 'move');
        if (captured === 'king') soundManager.play('king-capture');
      }
      setMessage(`${data.move?.from} → ${data.move?.to}`);

      const from = parseSquare(data.move?.from);
      const to = parseSquare(data.move?.to);
      if (from && to) setLastMove({ from, to });
    }
  }, [applyServerState]);

  const handleCardPlayed = useCallback((data: any) => {
    if (data.state) {
      applyServerState(data.state);
      const card = data.card || data.state?.currentCard;
      // El servidor también devuelve la carta a quien la jugó: ese ya la oyó.
      if (Date.now() - localCardSoundAt.current > 2000) soundManager.playCard(card?.type);
    }
  }, [applyServerState]);

  const handlePlayerJoined = useCallback((_data: any) => {
    loadRoom(false);
    setMessage('');
    setWaitingForPlayer(false);
    soundManager.play('opponent-joined');
  }, []);

  const loadRoom = async (skipForAI = false) => {
    // Skip room loading for AI mode - AI games are local with localStorage
    if (skipForAI) {
      const config = JSON.parse(localStorage.getItem('ai-game-config') || '{}');
      loadAIGame(id || `ai-${Date.now()}`, config);
      setGameId(id || `ai-${Date.now()}`);
      setLoading(false);
      return;
    }

    // En multiplayer, necesitamos roomCode para cargar la sala
    if (!roomCode) {
      setError(t('game:errors.roomNotFound'));
      setTimeout(() => navigate('/dashboard'), 3000);
      return;
    }

    try {
      const response = await api.get(`/rooms/${roomCode}`);
      const roomData = response.data;
      setRoom(roomData);
      setGameId(roomData.id);
      setWaitingForPlayer(!roomData.player2Id);

      if (roomData.status === 'PLAYING') {
        applyServerState(roomData);
      } else {
        const gm = new GameManager();
        const state = gm.getState();
        gameManagerRef.current = gm;
        setGameState(state);
      }
    } catch (error: any) {
      setError(t('game:errors.roomLoad'));
      setTimeout(() => navigate('/'), 2000);
    } finally {
      setLoading(false);
    }
  };

  const syncWithServer = useCallback(() => {
    if (id) {
      socketService.requestSync(id);
    }
  }, [id]);

  const handleCopyCode = () => {
    navigator.clipboard.writeText(roomCode);
    setCopied(true);
    soundManager.play('copy-code');
    setTimeout(() => setCopied(false), 2000);
  };

  const getValidMovesForPiece = useCallback((pos: Position): Position[] => {
    const gm = gameManagerRef.current;
    if (!gm) return [];
    // nica fuente de verdad: las reglas viven en MoveValidator, no aqu.
    return turnManager.getValidMoves(gm.getState(), pos);
  }, [turnManager]);

  const executeMove = useCallback(async (
    from: Position,
    to: Position,
    promotionType?: PieceType
  ) => {
    const gm = gameManagerRef.current;
    if (!gm) return;
    isMakingMoveRef.current = true;

    const currentState = gm.getState();
    const pieceType = currentState.board.getPieceAt(from)?.type || 'pawn';
    const actingColor = colorFor(currentState);

    try {
      const result = turnManager.makeMove(currentState, from, to, promotionType);

      if (!result.success) {
        setMessage(translateReason(t, result.reason) || t('game:invalidMove'));
        soundManager.play('block');
        return;
      }

      const newState = gm.getState();

      if (result.captured) {
        soundManager.play('capture');
        if (result.captured.type === 'king') {
          soundManager.play('king-capture');
        }
      } else {
        soundManager.play('move');
      }

      setGameState({ ...newState });
      saveAIGame(newState);
      setIsMyTurn(newState.currentPlayer === colorFor(newState));
      setLastMove({ from, to });

      // Mensaje prioritario: jaque mate > jaque > coronacin > captura
      if (result.checkmate) {
        setMessage(t('game:checkmateWinner', { color: t(`game:${newState.winner === 'white' ? 'white' : 'black'}`) }));
        soundManager.play('check');
      } else if (result.check) {
        setMessage(t('game:check'));
        soundManager.play('check');
      } else if (result.promoted) {
        setMessage(`${t('game:promotion')} ${getPieceLabel(t, result.promoted)}`);
      } else {
        setMessage('');
      }

      // En modo AI, no enviar al servidor
      if (!isVsAI && id) {
        const moveData = {
          // Posición en el historial: varias jugadas de un mismo turno no se pisan.
          moveNumber: newState.moveHistory.length,
          pieceType,
          from: `${from.file}${from.rank}`,
          to: `${to.file}${to.rank}`,
          captured: result.captured?.type,
          quality: String(result.quality || 'regular').toUpperCase(),
          newBoardState: serializeGameState(newState),
          newCardState: JSON.stringify({
            currentCard: newState.currentCard,
            deck: newState.deck.getAllCards(),
            discardPile: newState.deck.getDiscardPile()
          }),
          movesRemaining: newState.movesRemaining
        };
        await socketService.sendMove(id, moveData, actingColor.toUpperCase());
        setTimeout(() => syncWithServer(), 100);
      }
    } catch (error: any) {
      if (id) {
        console.error('[MOVE] Error:', error);
        setTimeout(() => syncWithServer(), 500);
      }
    } finally {
      isMakingMoveRef.current = false;
      setSelectedPiece(null);
      setValidMoves([]);
    }
  }, [id, colorFor, syncWithServer, turnManager, isVsAI, saveAIGame, t]);

  const clearSelection = useCallback(() => {
    setSelectedPiece(null);
    setValidMoves([]);
  }, []);

  const handleSquareClick = useCallback((pos: Position) => {
    const gm = gameManagerRef.current;
    if (!gm) return;
    if (pendingPromotion) return;

    const currentState = gm.getState();
    const myColor = colorFor(currentState);

    const selectOwnPiece = (target: Position): boolean => {
      const piece = currentState.board.getPieceAt(target);
      if (piece && piece.color === myColor) {
        setSelectedPiece(target);
        setValidMoves(getValidMovesForPiece(target));
        return true;
      }
      return false;
    };

    const canPlay = currentState.phase === 'playing'
      && currentState.currentPlayer === myColor
      && currentState.movesRemaining > 0;

    // Fuera de turno se puede inspeccionar una pieza propia, pero no moverla.
    if (!canPlay) {
      if (!selectOwnPiece(pos)) {
        setSelectedPiece(null);
        setValidMoves([]);
      }
      return;
    }

    if (selectedPiece) {
      const isValid = validMoves.some(m => m.file === pos.file && m.rank === pos.rank);

      if (isValid) {
        if (turnManager.isPromotion(currentState, selectedPiece, pos)) {
          setPendingPromotion({ from: selectedPiece, to: pos });
          return;
        }
        void executeMove(selectedPiece, pos);
        return;
      }

      if (!selectOwnPiece(pos)) {
        setSelectedPiece(null);
        setValidMoves([]);
      }
      return;
    }

    selectOwnPiece(pos);
  }, [selectedPiece, validMoves, colorFor, pendingPromotion, getValidMovesForPiece, executeMove, turnManager]);

  const confirmPromotion = useCallback((type: PieceType) => {
    const pending = pendingPromotion;
    setPendingPromotion(null);
    if (pending) void executeMove(pending.from, pending.to, type);
  }, [pendingPromotion, executeMove]);

  const handleRescueKing = useCallback(async () => {
    const gm = gameManagerRef.current;
    if (!gm) return;

    const actingColor = colorFor(gm.getState());
    const historyBefore = gm.getState().moveHistory.length;
    const result = turnManager.attemptKingRescue(gm.getState());
    const newState = gm.getState();
    const rescueEvent = newState.moveHistory.length > historyBefore
      ? toServerEvent(newState.moveHistory[newState.moveHistory.length - 1], newState.moveHistory.length)
      : undefined;

    setGameState({ ...newState });
    saveAIGame(newState);
    setIsMyTurn(newState.currentPlayer === colorFor(newState));
    setMessage(translateReason(t, result.reason));
    soundManager.play('wild-apply');

    if (!isVsAI && id) {
      try {
        await socketService.sendUpdate(id, {
          newBoardState: serializeGameState(newState),
          newCardState: JSON.stringify({
            currentCard: newState.currentCard,
            deck: newState.deck.getAllCards(),
            discardPile: newState.deck.getDiscardPile()
          }),
          movesRemaining: newState.movesRemaining,
          currentTurn: newState.currentPlayer.toUpperCase(),
          event: rescueEvent,
        }, actingColor.toUpperCase());
        setTimeout(() => syncWithServer(), 100);
      } catch (error) {
        console.error('[GamePage] Error al enviar el rescate del rey:', error);
        setTimeout(() => syncWithServer(), 500);
      }
    }
  }, [id, colorFor, syncWithServer, turnManager, isVsAI, saveAIGame, t]);

  const handleResign = useCallback(async () => {
    const gm = gameManagerRef.current;
    if (!gm) return;

    const newState = gm.getState();
    const myColor = colorFor(newState);
    const winner = myColor === 'white' ? 'black' : 'white';

    newState.phase = 'finished';
    newState.winner = winner;
    newState.movesRemaining = 0;

    setGameState({ ...newState });
    saveAIGame(newState);
    setMessage(t('game:resigned'));
    setEndReason('resign');
    soundManager.play('defeat');

    if (!isVsAI && id) {
      try {
        socketService.send('game:resign', {
          gameId: id,
          playerColor: myColor.toUpperCase(),
        });
      } catch (error) {
        console.error('[GamePage] Error al enviar rendicin:', error);
      }
    }

    setShowResignConfirm(false);
  }, [id, colorFor, isVsAI, saveAIGame, t]);

  const handleDrawCard = useCallback(async () => {
    const gm = gameManagerRef.current;
    if (!gm) return;

    // No permitir sacar carta si la IA está ejecutando su turno
    if (aiExecutingRef.current) {
      console.log('[HUMAN DRAW] ❌ SKIP: IA está ejecutando su turno');
      return;
    }

    const currentState = gm.getState();
    const actingColor = colorFor(currentState);
    const historyBefore = currentState.moveHistory.length;

    const result = turnManager.startTurn(currentState);

    if (result.skipped) {
      setMessage(translateReason(t, result.reason) || '');
      return;
    }

    const newState = gm.getState();
    const card: GameCard | null = result.card as GameCard | null;
    // Reverse, Skip y +2 quedan registrados como jugada en el historial.
    const cardEvent = newState.moveHistory.length > historyBefore
      ? toServerEvent(newState.moveHistory[newState.moveHistory.length - 1], newState.moveHistory.length)
      : undefined;

    // Skip y +2 cierran el turno dentro de startTurn: el estado ya pasó al
    // rival, pero igual hay que avisar al servidor (antes se cortaba aquí y
    // en multijugador el rival nunca recibía la carta ni el cambio de turno).
    setGameState({ ...newState });
    saveAIGame(newState);
    setIsMyTurn(newState.currentPlayer === colorFor(newState) && newState.phase === 'playing');
    setSelectedPiece(null);
    setValidMoves([]);
    setMessage(describeCardEffect(t, result.effect, result.card) || translateReason(t, result.reason) || '');

    soundManager.playCard(card?.type);
    localCardSoundAt.current = Date.now();

    if (!isVsAI && id) {
      try {
        await socketService.sendPlayCard(id, {
          card,
          newCardState: JSON.stringify({
            currentCard: newState.currentCard,
            deck: newState.deck.getAllCards(),
            discardPile: newState.deck.getDiscardPile()
          }),
          newBoardState: serializeGameState(newState),
          movesRemaining: newState.movesRemaining,
          currentTurn: newState.currentPlayer.toUpperCase(),
          event: cardEvent,
        }, actingColor.toUpperCase());

        setTimeout(() => syncWithServer(), 100);
      } catch (error) {
        console.error('[GamePage] Error al enviar carta:', error);
        setTimeout(() => syncWithServer(), 500);
      }
    }
  }, [colorFor, id, syncWithServer, turnManager, isVsAI, saveAIGame, t]);

  const myColor = colorFor(gameState);
  const opponentColor = oppositeColor(myColor);
  const hasShield = !!gameState?.players?.get(myColor)?.savedWild;
  const isKingCaptured = gameState?.phase === 'king-captured' && !!gameState?.kingCaptureState;
  const kingCaptureVictim = gameState?.kingCaptureState?.capturedKing?.color;
  const isFinished = gameState?.phase === 'finished';
  const iWon = gameState?.winner === myColor;

  const isPlaying = gameState?.phase === 'playing';
  const opponentHasShield = !!gameState?.players?.get(opponentColor)?.savedWild;
  const capturedByMe = gameState?.captureTracker?.getCapturedPieces(opponentColor) ?? [];
  const capturedByOpponent = gameState?.captureTracker?.getCapturedPieces(myColor) ?? [];
  const moveHistory: any[] = gameState?.moveHistory ?? [];
  const isMyMove = isPlaying && !waitingForPlayer && gameState?.currentPlayer === myColor;
  const canDraw = isMyMove && gameState?.movesRemaining === 0;
  const deckCount: number | null = gameState?.deck
    ? (gameState.deck.remainingCards ?? gameState.deck.cards?.length ?? null)
    : null;

  let turnTone = 'is-theirs';
  let turnKicker = '';
  let turnTitle = '';
  if (waitingForPlayer) {
    turnKicker = t('game:turnPanel.waiting');
    turnTitle = t('game:header.shareCode');
  } else if (isFinished || gameState?.phase === 'draw') {
    turnTone = 'is-over';
    turnKicker = t('game:gameOver');
    turnTitle = gameState?.phase === 'draw' ? t('game:modals.drawTitle') : (iWon ? t('game:modals.victory') : t('game:modals.defeat'));
  } else if (isKingCaptured) {
    turnTone = 'is-danger';
    turnKicker = t('game:playerBar.kingCaptured');
    turnTitle = kingCaptureVictim === myColor ? t('game:modals.rescueKing') : t('game:header.waiting');
  } else if (isMyMove) {
    turnTone = 'is-mine';
    turnKicker = t('game:header.yourTurn');
    turnTitle = (gameState?.movesRemaining ?? 0) > 0
      ? t('game:turnPanel.movesLeft', { count: gameState.movesRemaining })
      : t('game:turnPanel.drawNow');
  } else if (gameState) {
    turnKicker = t('game:turnPanel.theirTurn');
    turnTitle = isVsAI && isThinking ? t('game:aiThinking') : opponentNameInRoom;
  }

  // El historial sigue la última jugada.
  useEffect(() => {
    const el = historyListRef.current;
    if (el) el.scrollTop = el.scrollHeight;
    const strip = moveStripRef.current;
    if (strip) strip.scrollLeft = strip.scrollWidth;
  }, [moveHistory.length, showMoveHistory, historySheetOpen]);

  // Escape cierra hojas y deselecciona.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setHistorySheetOpen(false);
      setChatOpen(false);
      setSelectedPiece(null);
      setValidMoves([]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (loading) {
    return (
      <div className="game-loading fade-in">
        <img src="/logo-principal.svg" alt="" className="loading-icon" />
        <img src="/wordmark.svg" alt="ENROQUE" className="wordmark-img loading-wordmark" />
        {/* Si la carga falla (sala inexistente…) se explica aquí antes de redirigir */}
        {error ? (
          <div className="error-banner" role="alert">{error}</div>
        ) : (
          <div className="loading-text">{t('game:connecting')}</div>
        )}
      </div>
    );
  }

  if (syncing) {
    return (
      <div className="game-loading fade-in">
        <img src="/logo-principal.svg" alt="" className="loading-icon" />
        <img src="/wordmark.svg" alt="ENROQUE" className="wordmark-img loading-wordmark" />
        <div className="loading-text">{t('game:syncing')}</div>
      </div>
    );
  }

  return (
    <div className="game-page">
      {/* Header */}
      <header className="game-header">
        <div className="header-left">
          <img src="/logo-principal.svg" alt="ENROQUE" className="header-icon" />
          <img src="/wordmark.svg" alt="" aria-hidden="true" className="wordmark-img header-wordmark" />
        </div>

        {/* Hamburguesa (mvil/tablet) */}
        <button
          className={`hamburger-btn${menuAnimating ? ' menu-pop' : ''}`}
          onClick={() => {
            soundManager.play('button-click');
            setMenuAnimating(true);
            setMenuOpen(!menuOpen);
            setTimeout(() => setMenuAnimating(false), 300);
          }}
          aria-label={t('game:header.menu')}
          aria-expanded={menuOpen}
        >
          <span className="hamburger-line"></span>
          <span className="hamburger-line"></span>
          <span className="hamburger-line"></span>
        </button>

        {/* Botones desktop (se ocultan en mvil) */}
        <div className="header-right header-actions-desktop">
          {/* Reglas */}
          <button
            onClick={() => { soundManager.play('button-click'); setShowRules(true); }}
            className="btn-icon"
            title={t('game:header.howToPlay')}
            aria-label={t('game:header.howToPlay')}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
              <circle cx="12" cy="12" r="10"></circle>
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
              <line x1="12" y1="17" x2="12.01" y2="17"></line>
            </svg>
          </button>

          {/* Mute */}
          <button
            onClick={() => { const m = soundManager.toggleMute(); setMuted(m); }}
            className="btn-icon"
            title={muted ? t('game:header.unmute') : t('game:header.mute')}
            aria-label={muted ? t('game:header.unmute') : t('game:header.mute')}
          >
            {muted ? (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                <line x1="23" y1="9" x2="17" y2="15"></line>
                <line x1="17" y1="9" x2="23" y2="15"></line>
              </svg>
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
              </svg>
            )}
          </button>

          {/* Idioma */}
          <LanguageToggle />

          {/* Conexin */}
          {!isVsAI && <div className={`conn-dot conn-${connectionStatus}`} title={connectionStatus}></div>}

          {/* Rendirse */}
          {gameState?.phase === 'playing' && (
            <button
              onClick={() => { soundManager.play('button-click'); setShowResignConfirm(true); }}
              className="btn-icon btn-resign"
              title={t('game:header.resign')}
              aria-label={t('game:header.resign')}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                <polyline points="16 17 21 12 16 7"></polyline>
                <line x1="21" y1="12" x2="9" y2="12"></line>
              </svg>
            </button>
          )}

          {/* Salir */}
          <button onClick={() => { soundManager.play('button-click'); navigate('/dashboard'); }} className="btn-icon" title={t('game:header.leave')} aria-label={t('game:header.leave')}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        {/* Modo de partida (centro del header) */}
        <div className="gp-header-mode">
          {isVsAI ? (
            <span className="gp-mode-chip"><span className="gp-mode-dot" aria-hidden="true" />{opponentNameInRoom}</span>
          ) : roomCode ? (
            <span className="gp-mode-chip"><span className="gp-mode-dot" aria-hidden="true" />{t('game:header.room', { code: roomCode })}</span>
          ) : null}
        </div>
      </header>

      {/* Men mvil deslizable */}
      <div className={`mobile-menu ${menuOpen ? 'open' : ''}`}>
        <div className="mobile-menu-backdrop" onClick={() => setMenuOpen(false)}></div>
        <div className="mobile-menu-panel">
          {/* Header del menú: logo + cerrar */}
          <div className="mobile-menu-header">
            <div className="mm-header-brand">
              <img src="/logo-principal.svg" alt="" className="mm-header-logo" />
              <img src="/wordmark.svg" alt="" aria-hidden="true" className="mm-header-wordmark" />
            </div>
            <button className="mobile-menu-close" onClick={() => { soundManager.play('button-click'); setMenuOpen(false); }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18"></line>
                <line x1="6" y1="6" x2="18" y2="18"></line>
              </svg>
            </button>
          </div>

          <div className="mobile-menu-items">
            {/* Estado de conexión */}
            {!isVsAI && (
              <div className="mm-connection-status">
                <div className={`conn-dot conn-${connectionStatus}`} />
                <span>{connectionStatus === 'connected' ? t('game:header.connected') : connectionStatus === 'connecting' ? t('game:header.connecting') : t('game:header.disconnected')}</span>
              </div>
            )}

            {/* Indicadores de jugadores */}
            <div className="mm-players">
              <div className={`mm-player ${waitingForPlayer ? '' : (!isMyTurn ? 'mm-active' : '')}`}>
                <div className={`mm-player-dot ${opponentColor}-bar`} />
                <span className="mm-player-name">{waitingForPlayer ? t('game:header.noOpponent') : (opponentNameInRoom || '—')}</span>
                {!waitingForPlayer && !isMyTurn && <span className="mm-player-badge">{t('game:header.playing')}</span>}
              </div>
              <div className={`mm-player ${waitingForPlayer ? '' : (isMyTurn ? 'mm-active' : '')}`}>
                <div className={`mm-player-dot ${myColor}-bar`} />
                <span className="mm-player-name">{myNameInRoom}</span>
                {!waitingForPlayer && isMyTurn && <span className="mm-player-badge">{t('game:header.yourTurn')}</span>}
              </div>
            </div>

            {/* Info de turno compacta */}
            {gameState?.phase === 'playing' && !waitingForPlayer && (
              <div className="mm-turn-info">
                <span className={`mm-turn-label ${isMyTurn ? 'active' : ''}`}>
                  {isMyTurn ? `♟ ${t('game:header.yourTurn')}` : t('game:header.opponentTurn', { name: opponentNameInRoom })}
                </span>
                {gameState.movesRemaining > 0 && (
                  <span className="mm-moves">{gameState.movesRemaining} {t('game:turnBar.moves')}</span>
                )}
                {turnTimer !== null && turnTimer > 0 && (
                  <span className={`mm-timer ${turnTimer <= 30 ? 'timer-warning' : ''}`}>
                    {Math.floor(turnTimer / 60)}:{String(turnTimer % 60).padStart(2, '0')}
                  </span>
                )}
              </div>
            )}

            {/* Separador */}
            <div className="mm-divider" />

            {/* Acciones */}
            <button
              className="mobile-menu-item"
              onClick={() => { soundManager.play('button-click'); setMenuOpen(false); setShowRules(true); }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <circle cx="12" cy="12" r="10"></circle>
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path>
                <line x1="12" y1="17" x2="12.01" y2="17"></line>
              </svg>
              <span>{t('game:header.howToPlay')}</span>
            </button>

            <button
              className="mobile-menu-item"
              onClick={() => { const m = soundManager.toggleMute(); setMuted(m); }}
            >
              {muted ? (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                  <line x1="23" y1="9" x2="17" y2="15"></line>
                  <line x1="17" y1="9" x2="23" y2="15"></line>
                </svg>
              ) : (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
                </svg>
              )}
              <span>{muted ? t('game:header.unmute') : t('game:header.mute')}</span>
            </button>

            {gameState?.phase === 'playing' && (
              <button
                className="mobile-menu-item danger"
                onClick={() => { soundManager.play('button-click'); setMenuOpen(false); setShowResignConfirm(true); }}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                  <polyline points="16 17 21 12 16 7"></polyline>
                  <line x1="21" y1="12" x2="9" y2="12"></line>
                </svg>
                <span>{t('game:header.resign')}</span>
              </button>
            )}

            <button
              className="mobile-menu-item"
              onClick={() => { soundManager.play('button-click'); setMenuOpen(false); navigate('/dashboard'); }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                <polyline points="16 17 21 12 16 7"></polyline>
                <line x1="21" y1="12" x2="3" y2="12"></line>
              </svg>
              <span>{t('game:header.leave')}</span>
            </button>

            {/* Separador antes del toggle de idioma */}
            <div className="mm-divider" />

            {/* Toggle de idioma */}
            <LanguageToggle />
          </div>
        </div>
      </div>

      {/* Contenido principal: cuadrícula fija al alto de la pantalla (sin scroll) */}
      <main
        className={`gp-main${chatOpen ? ' is-chat-open' : ''}${historySheetOpen ? ' is-history-open' : ''}`}
        id="main-content"
      >
        {error && (
          <div className="gp-toast error-banner fade-in" role="alert">{error}</div>
        )}

        <div className="gp-stage">
          {/* Tira de jugadas (solo en vertical): toca para ver el historial completo */}
          {!waitingForPlayer && (
            <div
              className="gp-movestrip"
              ref={moveStripRef}
              role="button"
              tabIndex={0}
              aria-label={t('game:infoPanel.moveHistory')}
              onClick={() => { setChatOpen(false); setHistorySheetOpen(true); }}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setChatOpen(false); setHistorySheetOpen(true); } }}
            >
              {moveHistory.length === 0 ? (
                <span className="gp-movestrip-empty">{t('game:infoPanel.noMoves')}</span>
              ) : moveHistory.map((move: any, i: number) => (
                <span
                  key={i}
                  className={`gp-movestrip-item${move.player === myColor ? ' is-mine' : ''}${i === moveHistory.length - 1 ? ' is-last' : ''}${isSpecialMove(move) ? ' is-special' : ''}`}
                >
                  <span className="gp-movestrip-n">{i + 1}.</span>
                  <MoveEntry move={move} compact />
                </span>
              ))}
            </div>
          )}

          {/* Rival arriba, tú abajo */}
          <PlayerStrip
            position="top"
            name={waitingForPlayer ? t('game:header.noOpponent') : (isVsAI ? t('game:aiOpponent') : opponentNameInRoom)}
            subtitle={isVsAI ? `${t(`ai:difficulty.${aiDifficulty}`)} · ${t(`common:colors.${opponentColor}`)}` : undefined}
            isAI={isVsAI}
            color={opponentColor}
            active={isPlaying && !waitingForPlayer && gameState?.currentPlayer === opponentColor}
            captured={capturedByOpponent}
            advantage={materialOf(capturedByOpponent) - materialOf(capturedByMe)}
            timer={!isVsAI && gameState?.currentPlayer === opponentColor ? turnTimer : null}
            movesRemaining={gameState?.movesRemaining ?? 0}
            thinking={isVsAI && isThinking}
            hasShield={!waitingForPlayer && opponentHasShield}
          />

          <section className="gp-board-area" aria-label={t('common:accessibility.board')}>
            {waitingForPlayer ? (
              <div className="gp-waiting fade-in">
                <div className="waiting-spinner"></div>
                <p className="gp-waiting-title">{t('game:waitingForOpponent')}</p>
                <p className="gp-waiting-hint">{t('game:shareCodePrompt')}</p>
                <button
                  onClick={handleCopyCode}
                  className={`gp-code-btn ${copied ? 'copied' : ''}`}
                  aria-label={t('game:copyCode')}
                >
                  <span className="gp-code">{roomCode}</span>
                  {copied ? <Check size={20} weight="bold" /> : <Copy size={20} weight="bold" />}
                </button>
              </div>
            ) : gameState ? (
              <Board
                board={gameState.board}
                onSquareClick={handleSquareClick}
                onCancel={clearSelection}
                validMoves={validMoves}
                selectedPiece={selectedPiece}
                playerColor={myColor}
                lastMove={lastMove}
                checkSquare={gameState?.check ? MoveValidator.findKing(gameState.board, gameState.check.color) : null}
              />
            ) : null}
          </section>

          <PlayerStrip
            position="bottom"
            name={myNameInRoom}
            subtitle={`${t('game:you')} · ${t(`common:colors.${myColor}`)}`}
            color={myColor}
            active={isPlaying && !waitingForPlayer && gameState?.currentPlayer === myColor}
            captured={capturedByMe}
            advantage={materialOf(capturedByMe) - materialOf(capturedByOpponent)}
            timer={gameState?.currentPlayer === myColor ? turnTimer : null}
            movesRemaining={gameState?.movesRemaining ?? 0}
            hasShield={hasShield}
          />

          {/* Panel de juego: turno, carta, mazo, estado, jugadas y chat */}
          <aside className="gp-side">
            <div className="gp-info">
              {canDraw ? (
                <button type="button" className="gp-turn is-draw" onClick={handleDrawCard}>
                  <span className="gp-turn-kicker">{turnKicker}</span>
                  <span className="gp-turn-title">{t('game:drawCard')}</span>
                </button>
              ) : (
                <div className={`gp-turn ${turnTone}`} role="status" aria-live="polite">
                  <span className="gp-turn-kicker">{turnKicker}</span>
                  <span className="gp-turn-title">{turnTitle}</span>
                </div>
              )}

              {message && (
                <div key={message} className="gp-message fade-in" role="status" aria-live="polite">{message}</div>
              )}

              {(hasShield || gameState?.colorSwapped || gameState?.check || isKingCaptured) && (
                <div className="gp-chips">
                  {hasShield && (
                    <span className="gp-chip gp-chip--shield" title={t('game:infoPanel.shieldTooltip')}>
                      <ShieldCheck size={14} weight="fill" /> {t('game:infoPanel.shield')}
                    </span>
                  )}
                  {gameState?.colorSwapped && (
                    <span className="gp-chip gp-chip--reverse">
                      <ArrowsClockwise size={14} weight="bold" /> {t('game:playerBar.sideChanged')}
                    </span>
                  )}
                  {gameState?.check && (
                    <span className="gp-chip gp-chip--danger">{t('game:playerBar.check')}</span>
                  )}
                  {isKingCaptured && (
                    <span className="gp-chip gp-chip--danger">{t('game:playerBar.kingCaptured')}</span>
                  )}
                </div>
              )}
            </div>

            {!waitingForPlayer && (
              <div className="gp-cards">
                <div className="gp-card-slot">
                  <span className="gp-slot-label">{t('game:infoPanel.currentCard')}</span>
                  <div className="gp-card-face">
                    {gameState?.currentCard ? (
                      <CurrentCard card={gameState.currentCard} />
                    ) : (
                      <div className="gp-card-empty" aria-hidden="true" />
                    )}
                  </div>
                </div>

                <div className="gp-card-slot">
                  <span className="gp-slot-label">{t('game:infoPanel.deck')}</span>
                  <div className="gp-card-face">
                    <div
                      onClick={canDraw ? handleDrawCard : undefined}
                      onKeyDown={(e) => { if ((e.key === 'Enter' || e.key === ' ') && canDraw) { e.preventDefault(); handleDrawCard(); } }}
                      role="button"
                      tabIndex={canDraw ? 0 : -1}
                      aria-disabled={!canDraw}
                      aria-label={t('game:drawCard')}
                      className={`draw-deck gp-deck ${canDraw ? 'clickable' : 'disabled'}`}
                    >
                      <div className="draw-deck-inner">
                        <img src="/logo-principal.svg" alt="" className="draw-deck-logo" />
                      </div>
                      {deckCount !== null && <span className="gp-deck-count">{deckCount}</span>}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Historial: columna en pantallas anchas, hoja deslizante en móvil */}
            {!waitingForPlayer && (
              <section
                className={`gp-history${historySheetOpen ? ' is-open' : ''}`}
                aria-label={t('game:infoPanel.moveHistory')}
              >
                <div className="gp-history-bar">
                  <button
                    type="button"
                    className="gp-history-head"
                    onClick={() => { soundManager.play('button-click'); setShowMoveHistory(!showMoveHistory); }}
                    aria-expanded={showMoveHistory}
                  >
                    <ClockCounterClockwise size={16} weight="bold" />
                    <span>{t('game:infoPanel.moveHistory')}</span>
                    <span className="gp-history-count">{moveHistory.length}</span>
                    <CaretDown size={14} weight="bold" className="gp-history-caret" />
                  </button>
                  <button
                    type="button"
                    className="gp-sheet-close"
                    onClick={() => setHistorySheetOpen(false)}
                    aria-label={t('game:infoPanel.close')}
                  >
                    <X size={18} weight="bold" />
                  </button>
                </div>
                {(showMoveHistory || historySheetOpen) && (
                  <ol className="gp-history-list" ref={historyListRef}>
                    {moveHistory.length === 0 && (
                      <li className="gp-history-empty">{t('game:infoPanel.noMoves')}</li>
                    )}
                    {moveHistory.map((move: any, i: number) => (
                      <li key={i} className={`gp-history-item ${move.player === myColor ? 'is-mine' : 'is-theirs'}${isSpecialMove(move) ? ' is-special' : ''}`}>
                        <span className="gp-history-n">{i + 1}</span>
                        <MoveEntry move={move} />
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            )}

            <div className="gp-tools">
              {!waitingForPlayer && (
                <button
                  type="button"
                  className="gp-tool gp-tool--history"
                  onClick={() => { soundManager.play('button-click'); setChatOpen(false); setHistorySheetOpen(true); }}
                  aria-label={t('game:infoPanel.moveHistory')}
                >
                  <ClockCounterClockwise size={18} weight="bold" />
                  <span className="gp-tool-label">{t('game:infoPanel.moveHistory')}</span>
                  <span className="gp-history-count">{moveHistory.length}</span>
                </button>
              )}

              {/* Chat en partida */}
              {!waitingForPlayer && room?.status === 'PLAYING' && (
                <GameChat
                  gameId={gameId}
                  myUsername={myNameInRoom}
                  isOpen={chatOpen}
                  onToggle={() => { setHistorySheetOpen(false); setChatOpen(!chatOpen); }}
                />
              )}
            </div>
          </aside>

          {/* Barra inferior (solo en vertical): acciones siempre a mano */}
          <nav className="gp-nav" aria-label={t('game:header.menu')}>
            <button
              type="button"
              className="gp-nav-btn"
              onClick={() => { soundManager.play('button-click'); setChatOpen(false); setHistorySheetOpen(false); setMenuOpen(true); }}
            >
              <List weight="bold" aria-hidden="true" />
              <span>{t('game:nav.options')}</span>
            </button>
            {!waitingForPlayer && (
              <button
                type="button"
                className={`gp-nav-btn${historySheetOpen ? ' is-on' : ''}`}
                onClick={() => { soundManager.play('button-click'); setChatOpen(false); setHistorySheetOpen(!historySheetOpen); }}
                aria-expanded={historySheetOpen}
              >
                <span className="gp-nav-icon">
                  <ClockCounterClockwise weight="bold" aria-hidden="true" />
                  {moveHistory.length > 0 && <span className="gp-nav-badge">{moveHistory.length}</span>}
                </span>
                <span>{t('game:nav.moves')}</span>
              </button>
            )}
            {!waitingForPlayer && room?.status === 'PLAYING' ? (
              <button
                type="button"
                className={`gp-nav-btn${chatOpen ? ' is-on' : ''}`}
                onClick={() => { soundManager.play('button-click'); setHistorySheetOpen(false); setChatOpen(!chatOpen); }}
                aria-expanded={chatOpen}
              >
                <ChatCircleDots weight="bold" aria-hidden="true" />
                <span>{t('game:nav.chat')}</span>
              </button>
            ) : (
              <button
                type="button"
                className="gp-nav-btn"
                onClick={() => { soundManager.play('button-click'); setShowRules(true); }}
              >
                <Question weight="bold" aria-hidden="true" />
                <span>{t('game:nav.rules')}</span>
              </button>
            )}
            <button
              type="button"
              className={`gp-nav-btn${muted ? ' is-muted' : ''}`}
              onClick={() => { const m = soundManager.toggleMute(); setMuted(m); }}
              aria-pressed={muted}
              aria-label={muted ? t('game:header.unmute') : t('game:header.mute')}
            >
              {muted ? <SpeakerSlash weight="bold" aria-hidden="true" /> : <SpeakerHigh weight="bold" aria-hidden="true" />}
              <span>{muted ? t('game:nav.muted') : t('game:nav.sound')}</span>
            </button>
          </nav>
        </div>

        {(historySheetOpen || chatOpen) && (
          <div
            className="gp-sheet-backdrop"
            onClick={() => { setHistorySheetOpen(false); setChatOpen(false); }}
            aria-hidden="true"
          />
        )}
      </main>

      {/* Coronación: elegir pieza */}
      {pendingPromotion && (
        <div className="modal-overlay fade-in">
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-promotion-title">
            <h2 className="modal-title" id="modal-promotion-title">{t('game:modals.promotionTitle')}</h2>
            <p className="modal-text">{t('game:modals.promotionText')}</p>
            <div className="promotion-options">
              {PROMOTION_CHOICES.map((type) => {
                const previewPiece = PieceFactory.create(type, myColor, { file: 'a', rank: 1 });
                return (
                  <button
                    key={type}
                    className="promotion-option"
                    onClick={() => { soundManager.play('button-click'); confirmPromotion(type); }}
                  >
                    <span className="promotion-symbol">
                      <PieceSvg piece={previewPiece} className="promotion-piece-svg" />
                    </span>
                    <span className="promotion-label">{getPieceLabel(t, type)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Confirmación de rendición */}
      {showResignConfirm && (
        <div className="modal-overlay fade-in" onClick={() => setShowResignConfirm(false)}>
          <div className="modal-card modal-danger" role="dialog" aria-modal="true" aria-labelledby="modal-resign-title" onClick={(e) => e.stopPropagation()}>
            <div className="modal-badge" aria-hidden="true"><Flag size={34} weight="fill" /></div>
            <h2 className="modal-title" id="modal-resign-title">{t('game:modals.resignTitle')}</h2>
            <p className="modal-text">{t('game:modals.resignText')}</p>
            <div className="modal-actions">
              <button className="modal-btn modal-btn-secondary" onClick={() => setShowResignConfirm(false)} autoFocus>
                {t('game:modals.keepPlaying')}
              </button>
              <button className="modal-btn modal-btn-primary" onClick={handleResign}>
                {t('game:modals.resignButton')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rey capturado: rescate con el Wild */}
      {isKingCaptured && kingCaptureVictim === myColor && (
        <div className="modal-overlay fade-in">
          <div className="modal-card modal-danger modal-rescue" role="dialog" aria-modal="true" aria-labelledby="modal-kinglost-title">
            <div className="modal-badge" aria-hidden="true"><Crown size={34} weight="fill" /></div>
            <h2 className="modal-title" id="modal-kinglost-title">{t('game:modals.kingLostTitle')}</h2>
            <p className="modal-text">{t('game:modals.kingLostText')}</p>
            <button className="modal-btn modal-btn-primary" onClick={handleRescueKing} autoFocus>
              {t('game:modals.rescueKing')}
            </button>
          </div>
        </div>
      )}

      {isKingCaptured && kingCaptureVictim !== myColor && (
        <div className="modal-overlay fade-in">
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-kingtaken-title">
            <h2 className="modal-title" id="modal-kingtaken-title">{t('game:modals.kingTakenTitle')}</h2>
            <p className="modal-text">{t('game:modals.kingTakenText')}</p>
            <div className="modal-spinner"></div>
          </div>
        </div>
      )}

      {/* Fin de partida */}
      {isFinished && (
        <div className="modal-overlay fade-in">
          <div className={`modal-card ${iWon ? 'modal-win' : 'modal-danger'}`} role="dialog" aria-modal="true" aria-labelledby="modal-finished-title">
            <img src="/logo-principal.svg" alt="" className="modal-logo" />
            <h2 className="modal-title" id="modal-finished-title">{iWon ? t('game:modals.victory') : t('game:modals.defeat')}</h2>
            <p className="modal-text">
              {(() => {
                // El motivo real: rendición, jaque mate o rey capturado sin escudo.
                const lastRec: any = gameState?.moveHistory?.[gameState.moveHistory.length - 1];
                const reason = endReason ?? (lastRec?.captured === 'king' ? 'king' : 'checkmate');
                if (reason === 'resign') return iWon ? t('game:modals.opponentResigned') : t('game:modals.youResigned');
                if (reason === 'checkmate') return iWon ? t('game:modals.checkmateWin') : t('game:modals.checkmateLose');
                return iWon ? t('game:modals.victoryText') : t('game:modals.defeatText');
              })()}
            </p>
            <div className="modal-actions">
              <button
                className="modal-btn modal-btn-secondary"
                onClick={() => { soundManager.play('button-click'); navigate(`/analysis/${gameId}`); }}
              >
                <ChartBar size={18} weight="fill" /> {t('game:modals.analyze')}
              </button>
              {isVsAI && (
                <button
                  className="modal-btn modal-btn-secondary"
                  onClick={() => { soundManager.play('button-click'); navigate('/play-ai'); }}
                >
                  <ArrowCounterClockwise size={18} weight="bold" /> {t('game:modals.playAgain')}
                </button>
              )}
              <button
                className="modal-btn modal-btn-primary"
                onClick={() => { soundManager.play('button-click'); navigate('/dashboard'); }}
              >
                {t('game:modals.backHome')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tablas (ahogado o mazo agotado) */}
      {gameState?.phase === 'draw' && (
        <div className="modal-overlay fade-in">
          <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-draw-title">
            <img src="/logo-principal.svg" alt="" className="modal-logo" />
            <h2 className="modal-title" id="modal-draw-title">{t('game:modals.drawTitle')}</h2>
            <p className="modal-text">{t('game:modals.drawText')}</p>
            <div className="modal-actions">
              <button
                className="modal-btn modal-btn-secondary"
                onClick={() => { soundManager.play('button-click'); navigate(`/analysis/${gameId}`); }}
              >
                <ChartBar size={18} weight="fill" /> {t('game:modals.analyze')}
              </button>
              {isVsAI && (
                <button
                  className="modal-btn modal-btn-secondary"
                  onClick={() => { soundManager.play('button-click'); navigate('/play-ai'); }}
                >
                  <ArrowCounterClockwise size={18} weight="bold" /> {t('game:modals.playAgain')}
                </button>
              )}
              <button
                className="modal-btn modal-btn-primary"
                onClick={() => { soundManager.play('button-click'); navigate('/dashboard'); }}
              >
                {t('game:modals.backHome')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reglas de la variante */}
      {showRules && (
        <div className="modal-overlay fade-in" onClick={() => setShowRules(false)}>
          <div className="modal-card modal-rules" role="dialog" aria-modal="true" aria-labelledby="modal-rules-title" onClick={(e) => e.stopPropagation()}>
            <h2 className="modal-title" id="modal-rules-title">{t('game:modals.howToPlay')}</h2>
            <ul className="rules-list">
              {(t('game:modals.rules', { returnObjects: true }) as string[]).map((rule, i) => (
                <SafeHTML key={i} html={rule} as="li" />
              ))}
            </ul>
            <button className="modal-btn" onClick={() => setShowRules(false)}>{t('game:modals.gotIt')}</button>
          </div>
        </div>
      )}
    </div>
  );
};
