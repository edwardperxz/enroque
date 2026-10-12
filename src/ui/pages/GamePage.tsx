import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../services/api';
import { socketService } from '../../services/socketService';
import { Board } from '../components/Board';
import { CurrentCard } from '../components/CurrentCard';
import { PieceSvg } from '../components/PieceSvg';
import { AIThinkingIndicator } from '../components/AIThinkingIndicator';
import { GameManager, GameState, oppositeColor, PlayerColor } from '../../core/game-state';
import { TurnManager } from '../../game/turn-manager';
import { MoveValidator } from '../../chess/move-validator';
import { Position } from '../../core/position';
import { ChessBoard } from '../../core/board';
import { PieceFactory, PieceType } from '../../core/piece';
import { soundManager } from '../../services/soundManager';
import { useAIPlayer } from '../../hooks/useAIPlayer';
import { Difficulty } from '../../ai/types';
import type { GameCard } from '../../cards/card';
import { GameChat } from '../components/GameChat';
import { LanguageToggle } from '../components/LanguageToggle';
import { ChartBar } from '@phosphor-icons/react';
import {
  RoomData,
  getPieceLabel,
  PROMOTION_CHOICES,
  serializeGameState,
  parseSquare
} from './game-utils';

export const GamePage: React.FC = () => {
  const { t } = useTranslation();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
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
  const [muted, setMuted] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnimating, setMenuAnimating] = useState(false);
  const [lastMove, setLastMove] = useState<{ from: Position; to: Position } | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Position; to: Position } | null>(null);
  const [showRules, setShowRules] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [showResignConfirm, setShowResignConfirm] = useState(false);
  const [showMoveHistory, setShowMoveHistory] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [gameId, setGameId] = useState<string>('');
  /** Controla la visibilidad del overlay flotante de carta/mazo en tablet/móvil */
  const [showCardOverlay, setShowCardOverlay] = useState(false);
  /** Ref para detectar cuando se saca carta nueva y mostrar el overlay */
  const prevMovesRemainingRef = useRef<number>(0);
  /** Temporizador de turno (segundos restantes). null = sin lmite. */
  const [turnTimer, setTurnTimer] = useState<number | null>(null);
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

  // Overlay flotante de carta/mazo: se muestra al sacar carta nueva,
  // se oculta automáticamente después de 3s o al hacer un movimiento.
  const currentMovesRemaining = gameState?.movesRemaining ?? 0;
  useEffect(() => {
    // Detectar transición de 0 a >0 (se sacó carta)
    if (currentMovesRemaining > 0 && prevMovesRemainingRef.current === 0) {
      setShowCardOverlay(true);
      // Auto-ocultar después de 3 segundos
      const timer = setTimeout(() => setShowCardOverlay(false), 3000);
      return () => clearTimeout(timer);
    }
    prevMovesRemainingRef.current = currentMovesRemaining;
  }, [currentMovesRemaining]);

  // Ocultar overlay al hacer un movimiento
  useEffect(() => {
    if (lastMove) {
      setShowCardOverlay(false);
    }
  }, [lastMove]);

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
  const { getAIDecision: runAIMove, isThinking, thinkingTime } = useAIPlayer(aiDifficulty);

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
  const opponentNameInRoom = room
    ? (seatIsPlayer1 ? room.player2Name : room.player1Name) || 'Esperando...'
    : 'Esperando...';

  /** Color que manejo ahora mismo: se invierte con cada Reverse. */
  const colorFor = useCallback(
    (state: any): PlayerColor => (state?.colorSwapped ? oppositeColor(seatColor) : seatColor),
    [seatColor]
  );

  const turnManagerRef = useRef(new TurnManager());
  const gameManagerRef = useRef<GameManager | null>(null);
  const isMakingMoveRef = useRef(false);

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
    socketService.on('connected', () => {
      setConnectionStatus('connected');
      setSyncing(false);
    });
    socketService.on('disconnected', () => {
      setConnectionStatus('disconnected');
      setSyncing(true);
    });

    socketService.joinGame(id);
    loadRoom(false);

    return () => {
      socketService.off('game:state', handleGameStateUpdate);
      socketService.off('game:move', handleOpponentMove);
      socketService.off('game:play-card', handleCardPlayed);
      socketService.off('player:joined', handlePlayerJoined);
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
    console.log('════════════════════════════════════════');
    console.log('[AI EXEC] >>> START');
    console.log('[AI EXEC] aiExecutingRef was:', aiExecutingRef.current);
    if (aiExecutingRef.current) { console.log('[AI EXEC] <<< EARLY RETURN - already executing'); return; }
    aiExecutingRef.current = true;
    setAiExecutingMove(true);

    const turnMgr = turnManagerRef.current;
    let gs = state;
    console.log('[AI EXEC] currentPlayer:', gs.currentPlayer, '| phase:', gs.phase, '| movesRemaining:', gs.movesRemaining);
    console.log('[AI EXEC] seatColor:', seatColor, '| aiColor:', oppositeColor(colorFor(gs)), '| colorFor:', colorFor(gs));
    console.log('[AI EXEC] currentCard:', gs.currentCard ? `${gs.currentCard.type}(${gs.currentCard.color})` : 'null');
    console.log('════════════════════════════════════════');

    try {
      // Delay antes de que la IA saque carta (pausa entre turnos)
      await new Promise(r => setTimeout(r, 1500));

      // --- PASO 1: Sacar carta para la IA ---
      if (gs.movesRemaining === 0 || !gs.currentCard) {
        console.log('[AI EXEC] PASO 1: Sacar carta (movesRemaining=0 o no currentCard)');
        const drawResult = turnMgr.startTurn(gs);
        console.log('[AI EXEC] startTurn result:', JSON.stringify({
          skipped: drawResult.skipped,
          cardType: drawResult.card?.type,
          cardColor: drawResult.card?.color,
          moves: drawResult.effect?.moves,
          description: drawResult.effect?.description
        }));
        console.log('[AI EXEC] AFTER startTurn - currentPlayer:', gs.currentPlayer, '| movesRemaining:', gs.movesRemaining, '| phase:', gs.phase);

        if (drawResult.skipped) {
          console.log('[AI EXEC] >>> SKIPPED (startTurn returned skipped=true)');
          setMessage(drawResult.reason || 'IA pierde el turno');
          setGameState({ ...gs });
          saveAIGame(gs);
          const myTurn = gs.currentPlayer === colorFor(gs) && gs.phase === 'playing';
          console.log('[AI EXEC] setIsMyTurn:', myTurn, '(currentPlayer:', gs.currentPlayer, 'vs colorFor:', colorFor(gs), ')');
          return;
        }
        setMessage(drawResult.effect?.description || drawResult.reason || '');
        if (!drawResult.card || drawResult.card.type === 'number') {
          soundManager.play('card-draw');
        } else if (drawResult.card.type === 'wild') {
          soundManager.play('wild-draw');
        } else {
          soundManager.play('special-card');
        }
        setGameState({ ...gs });
        saveAIGame(gs);

        // Si la carta es Skip o +2, endTurn ya se llam internamente.
        if (drawResult.card && (drawResult.card.type === 'skip' || drawResult.card.type === 'draw-two')) {
          console.log('[AI EXEC] >>> SPECIAL CARD:', drawResult.card.type, '- early return');
          console.log('[AI EXEC] currentPlayer after endTurn:', gs.currentPlayer);
          setMessage(drawResult.effect?.description || '');
          setGameState({ ...gs });
          saveAIGame(gs);
          const myTurn = gs.currentPlayer === colorFor(gs) && gs.phase === 'playing';
          console.log('[AI EXEC] setIsMyTurn:', myTurn);
          console.log('[AI EXEC] <<< EARLY RETURN - special card handled');
          console.log('════════════════════════════════════════');
          return;
        }

        console.log('[AI EXEC] Waiting 800ms before AI decision...');
        await new Promise(r => setTimeout(r, 800));
      } else if (gs.currentCard?.type === 'reverse' && gs.movesRemaining > 0) {
        // IA ya tiene movimientos de Reverse — jugar directamente
        console.log('[AI EXEC] IA has Reverse moves (', gs.movesRemaining, ') — playing directly');
      }

      // --- PASO 2: Obtener decisin de la IA ---
      console.log('[AI EXEC] PASO 2: Getting AI decision...');
      const decision = await runAIMove(gs);
      console.log('[AI EXEC] AI decision:', decision.moves.length, 'moves, shouldRescueKing:', decision.shouldRescueKing);

      // Rescate de rey?
      if (decision.shouldRescueKing) {
        console.log('[AI EXEC] >>> King rescue triggered');
        const rescueResult = turnMgr.attemptKingRescue(gs);
        if (rescueResult.success) {
          setMessage(rescueResult.reason);
          soundManager.play('wild-apply');
          setGameState({ ...gs });
          // Despus del rescate, turno pasa al atacante (IA de nuevo)
          // Pero ya acabamos de terminar el turno del humano, as que la IA
          // necesita su propio startTurn.
          const aiResult = turnMgr.startTurn(gs);
          console.log('[AI EXEC] After king rescue startTurn:', aiResult.effect?.description);
          console.log('[AI EXEC] currentPlayer:', gs.currentPlayer, '| movesRemaining:', gs.movesRemaining);
          if (!aiResult.skipped) {
            setMessage(`${rescueResult.reason} → ${aiResult.effect?.description || aiResult.reason}`);
          }
          setGameState({ ...gs });
          saveAIGame(gs);
        }
        return;
      }

      // Sin movimientos legales?
      if (decision.moves.length === 0) {
        console.log('[AI EXEC] >>> No legal moves from AI - ending turn');
        turnMgr.endTurn(gs);
        console.log('[AI EXEC] After endTurn - currentPlayer:', gs.currentPlayer);
        setGameState({ ...gs });
        saveAIGame(gs);
        // Pasar al humano
        const humanResult = turnMgr.startTurn(gs);
        console.log('[AI EXEC] Human startTurn after no moves:', JSON.stringify({
          skipped: humanResult.skipped,
          cardType: humanResult.card?.type,
          description: humanResult.effect?.description
        }));
        console.log('[AI EXEC] After human startTurn - currentPlayer:', gs.currentPlayer, '| movesRemaining:', gs.movesRemaining);
        if (!humanResult.skipped) {
          setMessage(humanResult.effect?.description || humanResult.reason || '');
          if (!humanResult.card || humanResult.card.type === 'number') {
            soundManager.play('card-draw');
          } else if (humanResult.card.type === 'wild') {
            soundManager.play('wild-draw');
          } else {
            soundManager.play('special-card');
          }
        } else {
          setMessage('IA sin movimientos legales. ' + (humanResult.reason || ''));
        }
        setGameState({ ...gs });
        saveAIGame(gs);
        return;
      }

      // --- PASO 3: Ejecutar movimientos con delays ---
      console.log('[AI EXEC] PASO 3: Executing', decision.moves.length, 'moves');
      for (let i = 0; i < decision.moves.length; i++) {
        const aiMove = decision.moves[i];
        const from = parseSquare(aiMove.from);
        const to = parseSquare(aiMove.to);
        if (!from || !to) continue;

        console.log('[AI EXEC] Move', i + 1, ':', aiMove.from, '->', aiMove.to, '| movesRemaining before:', gs.movesRemaining);
        const moveResult = turnMgr.makeMove(gs, from, to, 'queen');
        console.log('[AI EXEC] Move result: success=', moveResult.success, '| captured:', moveResult.captured?.type || 'none', '| movesRemaining after:', gs.movesRemaining);
        if (!moveResult.success) { console.log('[AI EXEC] Move FAILED, continuing'); continue; }

        setLastMove({ from, to });

        // Sonidos y mensajes
        if (moveResult.captured) {
          soundManager.play('capture');
          if (moveResult.captured.type === 'king') {
            soundManager.play('king-capture');
          }
          setMessage(`¡${getPieceLabel(t, (aiMove.pieceType as PieceType) || 'pawn')} captura ${getPieceLabel(t, moveResult.captured.type)}!`);
        } else {
          soundManager.play('move');
          setMessage('');
        }

        if (moveResult.checkmate) {
          setMessage(`¡Jaque mate! Ganan las ${gs.winner === 'white' ? 'blancas' : 'negras'}.`);
          setGameState({ ...gs });
          saveAIGame(gs);
          // Partida terminada, no pasar al humano
          return;
        }
        if (moveResult.check) {
          setMessage('¡Jaque!');
          soundManager.play('check');
        } else if (moveResult.promoted) {
          setMessage(`¡Coronacin! ${getPieceLabel(t, moveResult.promoted)}`);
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
      console.log('[AI EXEC] PASO 4: endTurn check - movesRemaining:', gs.movesRemaining, '| phase:', gs.phase);
      if (gs.movesRemaining > 0 && gs.phase === 'playing') {
        turnMgr.endTurn(gs);
        console.log('[AI EXEC] endTurn called - currentPlayer now:', gs.currentPlayer);
      } else {
        console.log('[AI EXEC] Skipping endTurn (movesRemaining=0 or phase!=playing)');
      }

      // --- PASO 5: Pasar al humano ---
      console.log('[AI EXEC] PASO 5: Passing to human');
      console.log('[AI EXEC] Final state - currentPlayer:', gs.currentPlayer, '| colorFor:', colorFor(gs), '| phase:', gs.phase);
      setGameState({ ...gs });
      saveAIGame(gs);
      const humanTurn = gs.currentPlayer === colorFor(gs) && gs.phase === 'playing';
      setIsMyTurn(humanTurn);
      console.log('[AI EXEC] setIsMyTurn:', humanTurn);
      console.log('[AI EXEC] <<< AI TURN COMPLETE');
      console.log('════════════════════════════════════════');
    } catch (error) {
      console.error('[AI EXEC] *** ERROR:', error);
    } finally {
      aiExecutingRef.current = false;
      setAiExecutingMove(false);
      console.log('[AI EXEC] finally: aiExecutingRef = false');
    }
  }, [runAIMove, soundManager, saveAIGame]);

  // Trigger: cuando es turno de la IA y no hay un turno en progreso
  useEffect(() => {
    console.log('[AI TRIGGER] Checking - aiRef:', aiRef.current, '| gameState:', !!gameState, '| phase:', gameState?.phase, '| aiExecuting:', aiExecutingRef.current);
    if (!aiRef.current) { console.log('[AI TRIGGER] <<< SKIP - not AI mode'); return; }
    if (!gameState) { console.log('[AI TRIGGER] <<< SKIP - no gameState'); return; }
    if (gameState.phase !== 'playing') { console.log('[AI TRIGGER] <<< SKIP - phase not playing:', gameState.phase); return; }
    if (aiExecutingRef.current) { console.log('[AI TRIGGER] <<< SKIP - AI already executing'); return; }

    // Leer el estado ms reciente del GameManager para evitar closure stale
    const latestState = gameManagerRef.current?.getState();
    if (!latestState) { console.log('[AI TRIGGER] <<< SKIP - no latestState from GameManager'); return; }

    const aiColor = oppositeColor(colorFor(latestState));
    console.log('[AI TRIGGER] latestState.currentPlayer:', latestState.currentPlayer, '| aiColor:', aiColor, '| colorFor:', colorFor(latestState), '| match:', latestState.currentPlayer === aiColor);
    if (latestState.currentPlayer !== aiColor) { console.log('[AI TRIGGER] <<< SKIP - not AI player turn'); return; }

    // BUG FIX: Despus de Reverse, currentPlayer se invierte pero los movimientos
    // pertenecen al jugador que sac la carta. Si currentCard es 'reverse' y
    // movesRemaining > 0, los movimientos son del otro jugador — la IA debe esperar.
    if (latestState.currentCard?.type === 'reverse' && latestState.movesRemaining > 0) {
      console.log('[AI TRIGGER] <<< SKIP - Reverse card: moves belong to human player');
      return;
    }

    console.log('[AI TRIGGER] >>> TRIGGERING executeFullAITurn');
    executeFullAITurn(latestState);
  }, [gameState?.currentPlayer, gameState?.phase, executeFullAITurn, seatColor]);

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

    console.log('[AI RESCUE] >>> King captured! AI color:', aiColor, '| captured king color:', capturedKingColor);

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
          console.log('[AI RESCUE] No wild saved - game over');
          aiExecutingRef.current = false;
          setAiExecutingMove(false);
          // Game over - la IA perdi porque no tiene wild
          turnMgr.attemptKingRescue(gs);
          setGameState({ ...gs });
          saveAIGame(gs);
          return;
        }

        console.log('[AI RESCUE] >>> Attempting king rescue with wild');
        const rescueResult = turnMgr.attemptKingRescue(gs);

        if (rescueResult.success) {
          setMessage(rescueResult.reason);
          soundManager.play('wild-apply');
          setGameState({ ...gs });
          saveAIGame(gs);

          // Despus del rescate, turno pasa al atacante (humano)
          // La IA gast su turno en el rescate, as que el humano saca carta
          const humanResult = turnMgr.startTurn(gs);
          if (!humanResult.skipped) {
            setMessage(`${rescueResult.reason} → ${humanResult.effect?.description || humanResult.reason || ''}`);
            if (!humanResult.card || humanResult.card.type === 'number') {
              soundManager.play('card-draw');
            } else if (humanResult.card.type === 'wild') {
              soundManager.play('wild-draw');
            } else {
              soundManager.play('special-card');
            }
          }
          setGameState({ ...gs });
          saveAIGame(gs);
          console.log('[AI RESCUE] <<< Rescue complete - human turn now');
        } else {
          console.log('[AI RESCUE] <<< Rescue failed:', rescueResult.reason);
          setGameState({ ...gs });
        }
      } catch (error) {
        console.error('[AI RESCUE] *** ERROR:', error);
      } finally {
        aiExecutingRef.current = false;
        setAiExecutingMove(false);
      }
    }, 1000);
  }, [gameState?.phase, gameState?.kingCaptureState, soundManager, saveAIGame]);

  // Sonido de tablas cuando la partida termina en empate
  useEffect(() => {
    if (gameState?.phase === 'draw') {
      soundManager.play('draw');
    }
  }, [gameState?.phase]);

  // Sonido de victoria/derrota cuando termina la partida
  const prevPhaseRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (gameState?.phase === 'finished' && prevPhaseRef.current !== 'finished') {
      if (gameState && gameState?.winner === colorFor(gameState)) {
        soundManager.play('victory');
      } else {
        soundManager.play('defeat');
      }
    }
    prevPhaseRef.current = gameState?.phase;
  }, [gameState?.phase, gameState?.winner, colorFor]);

  // Temporizador de turno: controlado por el servidor via turnStartedAt.
  // El cliente calcula el tiempo restante desde el timestamp del servidor
  // y hace countdown local para actualizacin suave.
  useEffect(() => {
    if (!gameState || gameState.phase !== 'playing' || waitingForPlayer) {
      setTurnTimer(null);
      return;
    }

    const myColor = colorFor(gameState);
    if (gameState.currentPlayer !== myColor) {
      setTurnTimer(null);
      return;
    }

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
        if (prev <= 10 && !timerWarningSentRef.current) {
          // Advertencia cuando quedan 10 segundos o menos
          timerWarningSentRef.current = true;
          soundManager.play('timer-warning');
        }
        if (prev <= 1) {
          setMessage('Tiempo agotado');
          // Notificar al servidor SOLO una vez por turno (y solo en multiplayer)
          if (!timeoutSentRef.current && id && !isVsAI) {
            timeoutSentRef.current = true;
            socketService.sendTurnTimeout(id, myColor.toUpperCase());
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [gameState?.turnNumber, gameState?.currentPlayer, gameState?.phase, room?.turnStartedAt, colorFor, waitingForPlayer, id]);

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
          } catch (e) {}
        }
      }

      currentState.currentPlayer = serverState.currentTurn?.toLowerCase() || currentState.currentPlayer;
      currentState.movesRemaining = serverState.movesRemaining !== undefined ? serverState.movesRemaining : currentState.movesRemaining;

      gameManagerRef.current = gm;
      setGameState({ ...currentState });
      setIsMyTurn(currentState.currentPlayer === colorFor(currentState));
    } catch (error) {
      console.error('[GamePage] Error al aplicar estado del servidor:', error);
    }
  }, [colorFor]);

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
      soundManager.play('move');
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
      if (card?.type === 'wild') {
        soundManager.play('wild-draw');
      } else if (card?.type === 'number') {
        soundManager.play('card-draw');
      } else {
        soundManager.play('special-card');
      }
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
      setError('Sala no encontrada. Vuelve a unirte desde la sala de espera.');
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
      setError('Error al cargar la sala');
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
    console.log('[MOVE] >>> executeMove:', from.file + from.rank, '->', to.file + to.rank);
    const gm = gameManagerRef.current;
    if (!gm) { console.log('[MOVE] <<< SKIP - no GameManager'); return; }
    if (isMakingMoveRef.current) { console.log('[MOVE] <<< SKIP - already making move'); return; }
    isMakingMoveRef.current = true;

    const currentState = gm.getState();
    const pieceType = currentState.board.getPieceAt(from)?.type || 'pawn';
    const actingColor = colorFor(currentState);
    console.log('[MOVE] currentPlayer:', currentState.currentPlayer, '| actingColor:', actingColor, '| movesRemaining:', currentState.movesRemaining);

    try {
      const result = turnManager.makeMove(currentState, from, to, promotionType);
      console.log('[MOVE] makeMove result: success=', result.success, '| captured:', result.captured?.type || 'none', '| movesRemaining:', currentState.movesRemaining, '| phase:', currentState.phase);

      if (!result.success) {
        console.log('[MOVE] <<< FAILED:', result.reason);
        setMessage(result.reason || 'Movimiento invlido');
        soundManager.play('block');
        return;
      }

      const newState = gm.getState();
      console.log('[MOVE] After move - currentPlayer:', newState.currentPlayer, '| movesRemaining:', newState.movesRemaining, '| phase:', newState.phase);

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
        setMessage(`¡Jaque mate! Ganan las ${newState.winner === 'white' ? 'blancas' : 'negras'}.`);
        soundManager.play('special-card');
      } else if (result.check) {
        setMessage('¡Jaque!');
        soundManager.play('check');
      } else if (result.promoted) {
        setMessage(`¡Coronacin! ${getPieceLabel(t, result.promoted)}`);
      } else {
        setMessage('');
      }

      // En modo AI, no enviar al servidor
      if (!isVsAI && id) {
        const moveData = {
          moveNumber: newState.turnNumber,
          pieceType,
          from: `${from.file}${from.rank}`,
          to: `${to.file}${to.rank}`,
          captured: result.captured?.type,
          quality: result.quality || 'regular',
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
      console.log('[MOVE] setIsMyTurn:', newState.currentPlayer === colorFor(newState));
    } catch (error: any) {
      if (id) {
        console.error('[MOVE] Error:', error);
        setTimeout(() => syncWithServer(), 500);
      }
    } finally {
      isMakingMoveRef.current = false;
      setSelectedPiece(null);
      setValidMoves([]);
      console.log('[MOVE] <<< COMPLETE');
    }
  }, [id, colorFor, syncWithServer, turnManager, isVsAI, saveAIGame]);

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
    const result = turnManager.attemptKingRescue(gm.getState());
    const newState = gm.getState();

    setGameState({ ...newState });
    saveAIGame(newState);
    setIsMyTurn(newState.currentPlayer === colorFor(newState));
    setMessage(result.reason);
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
          currentTurn: newState.currentPlayer.toUpperCase()
        }, actingColor.toUpperCase());
        setTimeout(() => syncWithServer(), 100);
      } catch (error) {
        console.error('[GamePage] Error al enviar el rescate del rey:', error);
        setTimeout(() => syncWithServer(), 500);
      }
    }
  }, [id, colorFor, syncWithServer, turnManager, isVsAI, saveAIGame]);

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
    setMessage('Te has rendido.');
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
  }, [id, colorFor, turnManager, isVsAI, saveAIGame]);

  const handleDrawCard = useCallback(async () => {
    console.log('════════════════════════════════════════');
    console.log('[HUMAN DRAW] >>> START');
    const gm = gameManagerRef.current;
    if (!gm) { console.log('[HUMAN DRAW] <<< SKIP - no GameManager'); return; }

    const currentState = gm.getState();
    const actingColor = colorFor(currentState);
    console.log('[HUMAN DRAW] currentPlayer:', currentState.currentPlayer, '| actingColor:', actingColor, '| movesRemaining:', currentState.movesRemaining);
    console.log('[HUMAN DRAW] phase:', currentState.phase, '| isVsAI:', isVsAI);

    if (currentState.currentPlayer !== actingColor) { console.log('[HUMAN DRAW] <<< SKIP - not my turn (currentPlayer != actingColor)'); return; }
    if (currentState.movesRemaining > 0) { console.log('[HUMAN DRAW] <<< SKIP - still has moves remaining'); return; }

    console.log('[HUMAN DRAW] Calling startTurn...');
    const result = turnManager.startTurn(currentState);
    console.log('[HUMAN DRAW] startTurn result:', JSON.stringify({
      skipped: result.skipped,
      cardType: result.card?.type,
      cardColor: result.card?.color,
      moves: result.effect?.moves,
      description: result.effect?.description
    }));
    console.log('[HUMAN DRAW] AFTER startTurn - currentPlayer:', currentState.currentPlayer, '| movesRemaining:', currentState.movesRemaining, '| phase:', currentState.phase);

    if (result.skipped) {
      console.log('[HUMAN DRAW] >>> SKIPPED (startTurn returned skipped=true)');
      setMessage(result.reason || '');
      console.log('[HUMAN DRAW] <<< RETURN - skipped');
      console.log('════════════════════════════════════════');
      return;
    }

    const newState = gm.getState();
    const card: GameCard | null = result.card as GameCard | null;

    // Si la carta es Skip o +2, endTurn ya se llam internamente.
    if (card && (card.type === 'skip' || card.type === 'draw-two')) {
      console.log('[HUMAN DRAW] >>> SPECIAL CARD:', card.type, '- early return path');
      console.log('[HUMAN DRAW] currentPlayer after endTurn:', newState.currentPlayer);
      setGameState({ ...newState });
      saveAIGame(newState);
      setSelectedPiece(null);
      setValidMoves([]);
      setMessage(result.effect?.description || '');
      const myTurnNow = newState.currentPlayer === colorFor(newState) && newState.phase === 'playing';
      setIsMyTurn(myTurnNow);
      console.log('[HUMAN DRAW] setIsMyTurn:', myTurnNow, '(currentPlayer:', newState.currentPlayer, 'vs colorFor:', colorFor(newState), ')');
      console.log('[HUMAN DRAW] <<< RETURN - special card handled');
      console.log('════════════════════════════════════════');
      return;
    }

    console.log('[HUMAN DRAW] Normal card:', card?.type, 'value:', card?.value, '| movesRemaining:', newState.movesRemaining);
    setGameState({ ...newState });
    saveAIGame(newState);
    const myTurnNow = newState.currentPlayer === colorFor(newState);
    setIsMyTurn(myTurnNow);
    console.log('[HUMAN DRAW] setIsMyTurn:', myTurnNow);
    setSelectedPiece(null);
    setValidMoves([]);
    setMessage(result.effect?.description || result.reason || '');

    if (!card || card.type === 'number') {
      soundManager.play('card-draw');
    } else if (card.type === 'wild') {
      soundManager.play('wild-draw');
    } else {
      soundManager.play('special-card');
    }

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
          currentTurn: newState.currentPlayer.toUpperCase()
        }, actingColor.toUpperCase());

        setTimeout(() => syncWithServer(), 100);
      } catch (error) {
        console.error('[GamePage] Error al enviar carta:', error);
        setTimeout(() => syncWithServer(), 500);
      }
    }
    console.log('[HUMAN DRAW] <<< COMPLETE');
    console.log('════════════════════════════════════════');
  }, [colorFor, id, syncWithServer, turnManager, isVsAI, saveAIGame]);

  const myColor = colorFor(gameState);
  const opponentColor = oppositeColor(myColor);
  const hasShield = !!gameState?.players?.get(myColor)?.savedWild;
  const isKingCaptured = gameState?.phase === 'king-captured' && !!gameState?.kingCaptureState;
  const kingCaptureVictim = gameState?.kingCaptureState?.capturedKing?.color;
  const isFinished = gameState?.phase === 'finished';
  const iWon = gameState?.winner === myColor;

  if (loading) {
    return (
      <div className="game-loading fade-in">
        <img src="/logo-principal.svg" alt="" className="loading-icon" />
        <img src="/wordmark.svg" alt="ENROQUE" className="wordmark-img loading-wordmark" />
        <div className="loading-text">Conectando...</div>
      </div>
    );
  }

  if (syncing) {
    return (
      <div className="game-loading fade-in">
        <img src="/logo-principal.svg" alt="" className="loading-icon" />
        <img src="/wordmark.svg" alt="ENROQUE" className="wordmark-img loading-wordmark" />
        <div className="loading-text">Sincronizando partida...</div>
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
          aria-label="Men"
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
            title="Cómo se juega"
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
            title={muted ? 'Activar sonido' : 'Silenciar'}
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

          {/* Conexin */}
          <div className={`conn-dot conn-${connectionStatus}`} title={connectionStatus}></div>

          {/* Rendirse */}
          {gameState?.phase === 'playing' && (
            <button
              onClick={() => { soundManager.play('button-click'); setShowResignConfirm(true); }}
              className="btn-icon btn-resign"
              title="Rendirse"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                <polyline points="16 17 21 12 16 7"></polyline>
                <line x1="21" y1="12" x2="9" y2="12"></line>
              </svg>
            </button>
          )}

          {/* Salir */}
          <button onClick={() => { soundManager.play('button-click'); navigate('/'); }} className="btn-icon" title="Salir">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <line x1="18" y1="6" x2="6" y2="18"></line>
              <line x1="6" y1="6" x2="18" y2="18"></line>
            </svg>
          </button>
        </div>

        {/* Indicadores de jugadores + turno (dentro del header, visible en desktop) */}
        <div className="header-game-info">
          <div className={`hgi-player ${waitingForPlayer ? '' : (!isMyTurn ? 'hgi-active' : '')}`}>
            <div className={`hgi-dot ${opponentColor}-bar`} />
            <span className="hgi-name">{waitingForPlayer ? t('game:header.noOpponent') : (opponentNameInRoom || '—')}</span>
            {!waitingForPlayer && !isMyTurn && <span className="hgi-turn-badge">Jugando</span>}
          </div>

          {gameState?.phase === 'playing' && !waitingForPlayer && (
            <div className="hgi-turn-info">
              {isMyTurn ? (
                <span className="hgi-turn-label active">Tu turno</span>
              ) : (
                <span className="hgi-turn-label">{t('game:header.shareCode')}</span>
              )}
              {gameState.movesRemaining > 0 && (
                <span className="hgi-moves">{gameState.movesRemaining} movs</span>
              )}
              {turnTimer !== null && turnTimer > 0 && (
                <span className={`hgi-timer ${turnTimer <= 30 ? 'timer-warning' : ''}`}>
                  {Math.floor(turnTimer / 60)}:{String(turnTimer % 60).padStart(2, '0')}
                </span>
              )}
            </div>
          )}

          {waitingForPlayer && (
            <div className="hgi-turn-info">
              <span className="hgi-turn-label">Compartir código</span>
            </div>
          )}

          <div className={`hgi-player ${waitingForPlayer ? '' : (isMyTurn ? 'hgi-active' : '')}`}>
            <div className={`hgi-dot ${myColor}-bar`} />
            <span className="hgi-name">{myNameInRoom}</span>
            {!waitingForPlayer && isMyTurn && <span className="hgi-turn-badge">Tu turno</span>}
          </div>
        </div>
      </header>

      {/* Barra mini de indicadores para tablet/móvil (debajo del header) */}
      <div className="mini-game-bar">
        <div className={`mini-player-indicator ${waitingForPlayer ? '' : (!isMyTurn ? 'mini-active' : '')}`}>
          <div className={`mini-dot ${opponentColor}-bar`} />
          <span className="mini-name">{waitingForPlayer ? t('game:header.noOpponent') : (opponentNameInRoom || '—')}</span>
        </div>

        {gameState?.phase === 'playing' && !waitingForPlayer && (
          <>
            <div className="mini-card-slot">
              <CurrentCard card={gameState?.currentCard} />
            </div>
            <div className="mini-turn-info">
              {isMyTurn ? (
                <span className="mini-label active">{t('game:header.yourTurn')}</span>
              ) : (
                <span className="mini-label">{t('game:header.opponentTurn', { name: opponentNameInRoom })}</span>
              )}
              {gameState.movesRemaining > 0 && (
                <span className="mini-moves">{gameState.movesRemaining}{t('game:turnBar.moves')}</span>
              )}
              {turnTimer !== null && turnTimer > 0 && (
                <span className={`mini-timer ${turnTimer <= 30 ? 'timer-warning' : ''}`}>
                  {Math.floor(turnTimer / 60)}:{String(turnTimer % 60).padStart(2, '0')}
                </span>
              )}
            </div>
          </>
        )}

        {waitingForPlayer && (
          <div className="mini-turn-info">
            <span className="mini-label">{t('game:header.shareCode')}</span>
          </div>
        )}

        <div className={`mini-player-indicator ${waitingForPlayer ? '' : (isMyTurn ? 'mini-active' : '')}`}>
          <div className={`mini-dot ${myColor}-bar`} />
          <span className="mini-name">{myNameInRoom}</span>
        </div>
      </div>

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
            <div className="mm-connection-status">
              <div className={`conn-dot conn-${connectionStatus}`} />
              <span>{connectionStatus === 'connected' ? t('game:header.connected') : connectionStatus === 'connecting' ? t('game:header.connecting') : t('game:header.disconnected')}</span>
            </div>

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
              onClick={() => { soundManager.play('button-click'); setMenuOpen(false); navigate('/'); }}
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

      {/* Contenido principal */}
      <main className="game-main" id="main-content">
        {error && (
          <div className="error-banner fade-in">{error}</div>
        )}

        <div className="game-container">
          {/* Seccin del tablero */}
          <div className="board-section">
            {/* Tablero */}
            <div className="board-container">
              {/* Indicador de IA pensando (solo modo vs IA) */}
              {isVsAI && <AIThinkingIndicator isThinking={isThinking} thinkingTime={thinkingTime} />}

              {waitingForPlayer ? (
                <div className="waiting-overlay fade-in">
                  <div className="waiting-content">
                    <div className="waiting-spinner"></div>
                    <div className="waiting-code code-reveal">{roomCode}</div>
                    <button
                      onClick={handleCopyCode}
                      className={`waiting-copy-btn ${copied ? 'copied' : ''}`}
                    >
                      {copied ? (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <polyline points="20 6 9 17 4 12"></polyline>
                        </svg>
                      ) : (
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                          <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
                        </svg>
                      )}
                    </button>
                  </div>
                </div>
              ) : gameState ? (
                <Board
                  board={gameState.board}
                  onSquareClick={handleSquareClick}
                  validMoves={validMoves}
                  selectedPiece={selectedPiece}
                  playerColor={myColor}
                  lastMove={lastMove}
                  checkSquare={gameState?.check ? MoveValidator.findKing(gameState.board, gameState.check.color) : null}
                />
              ) : null}

              {/* Overlay flotante de carta/mazo (tablet/móvil) */}
              <div className={`card-overlay ${showCardOverlay ? 'card-overlay-visible' : ''}`}>
                <div className="card-overlay-content">
                  <CurrentCard card={gameState?.currentCard} />
                  {gameState?.phase === 'playing' && gameState?.movesRemaining === 0 && !waitingForPlayer && (
                    <div
                      onClick={gameState.currentPlayer === myColor ? handleDrawCard : undefined}
                      className={`draw-deck ${gameState.currentPlayer === myColor && !waitingForPlayer ? 'clickable' : 'disabled'}`}
                    >
                      <div className="draw-deck-inner">
                        <img src="/logo-principal.svg" alt="" className="draw-deck-logo" />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Panel lateral / info del juego */}
          <div className="info-panel">
            {/* Fila superior: carta + mazo lado a lado */}
            <div className="info-panel-actions">
              <CurrentCard card={gameState?.currentCard} />

              {gameState?.phase === 'playing' && gameState?.movesRemaining === 0 && !waitingForPlayer && (
                <div className="card-draw-section">
                  <div
                    onClick={gameState.currentPlayer === myColor ? handleDrawCard : undefined}
                    className={`draw-deck ${gameState.currentPlayer === myColor && !waitingForPlayer ? 'clickable' : 'disabled'}`}
                  >
                    <div className="draw-deck-inner">
                      <img src="/logo-principal.svg" alt="" className="draw-deck-logo" />
                    </div>
                  </div>
                  {gameState.currentPlayer === myColor && (
                    <p className="draw-hint">Sacar</p>
                  )}
                  {gameState?.deck && (
                    <p className="deck-count">{gameState.deck.remainingCards ?? gameState.deck.cards?.length ?? '?'} restantes</p>
                  )}
                </div>
              )}
            </div>

            {/* Mensaje del juego — aria-live para lectores de pantalla */}
            {message && (
              <div className="game-message fade-in" role="status" aria-live="polite">{message}</div>
            )}

            {/* Fila inferior: escudo + estado */}
            <div className="info-panel-footer">
              {hasShield && (
                <div className="shield-badge" title="Tienes un Wild guardado: salva a tu rey una vez">
                  <svg className="shield-badge-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                  </svg>
                  <span className="shield-badge-text">Escudo</span>
                </div>
              )}

              <div className="compact-status">
                <div className="status-chip status-chip-turn">
                  <span
                    className={`turn-color-dot ${gameState?.currentPlayer === 'white' ? 'dot-white' : 'dot-black'}`}
                  />
                  <span>{gameState?.currentPlayer === 'white' ? 'Blancas' : 'Negras'}</span>
                </div>
                {gameState?.colorSwapped && (
                  <div className="status-chip reverse">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                      <path d="M1 4v6h6M23 20v-6h-6"/>
                      <path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"/>
                    </svg>
                    Bando cambiado
                  </div>
                )}
                {gameState?.phase === 'king-captured' && (
                  <div className="status-chip danger">Rey capturado!</div>
                )}
                {gameState?.check && (
                  <div className="status-chip check">Jaque!</div>
                )}
              </div>
            </div>

            {/* Piezas capturadas — indicador visual */}
            {gameState?.capturedPieces && (
              <div className="captured-pieces-row">
                <div className="captured-group">
                  <span className="captured-label">Tus capturas</span>
                  <div className="captured-list">
                    {(gameState.capturedPieces[opponentColor] || []).length > 0
                      ? (gameState.capturedPieces[opponentColor] || []).map((p: any, i: number) => (
                          <span key={i} className={`captured-piece captured-${p.type}`} title={getPieceLabel(t, p.type as PieceType)}>
                            <PieceSvg piece={{ type: p.type as PieceType, color: p.color as PlayerColor, hasMoved: false, position: undefined }as any} />
                          </span>
                        ))
                      : <span className="captured-empty">—</span>}
                  </div>
                </div>
                <div className="captured-group">
                  <span className="captured-label">Perdidas</span>
                  <div className="captured-list">
                    {(gameState.capturedPieces[myColor] || []).length > 0
                      ? (gameState.capturedPieces[myColor] || []).map((p: any, i: number) => (
                          <span key={i} className={`captured-piece captured-${p.type}`} title={getPieceLabel(t, p.type as PieceType)}>
                            <PieceSvg piece={{ type: p.type as PieceType, color: p.color as PlayerColor, hasMoved: false, position: undefined }as any} />
                          </span>
                        ))
                      : <span className="captured-empty">—</span>}
                  </div>
                </div>
              </div>
            )}

            {/* Historial de jugadas (expandible) */}
            {gameState?.moveHistory && gameState.moveHistory.length > 0 && (
              <div className="move-history-section">
                <button
                  className="move-history-toggle"
                  onClick={() => { soundManager.play('button-click'); setShowMoveHistory(!showMoveHistory); }}
                  aria-expanded={showMoveHistory}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                    <circle cx="12" cy="12" r="10"/>
                    <polyline points="12 6 12 12 16 14"/>
                  </svg>
                  {showMoveHistory ? 'Ocultar' : 'Jugadas'} ({gameState.moveHistory.length})
                </button>
                {showMoveHistory && (
                  <div className="move-history-list">
                    {gameState.moveHistory.slice(-20).map((move: any, i: number) => (
                      <div key={i} className={`move-history-item ${move.player === myColor ? 'my-move' : 'opponent-move'}`}>
                        <span className="move-number">{move.turnNumber}.</span>
                        <span className="move-piece">{move.piece}</span>
                        <span className="move-squares">{move.from}→{move.to}</span>
                        {move.captured && <span className="move-capture" title={`Captur ${move.captured}`}>X</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Chat en partida */}
            {!waitingForPlayer && room?.status === 'PLAYING' && (
              <GameChat
                gameId={gameId}
                myUsername={myNameInRoom}
                isOpen={chatOpen}
                onToggle={() => setChatOpen(!chatOpen)}
              />
            )}
          </div>
        </div>
      </main>

      {/* Coronacin: elegir pieza */}
      {pendingPromotion && (
        <div className="modal-overlay fade-in">
          <div className="modal-card">
            <h2 className="modal-title">Coronacin!</h2>
            <p className="modal-text">Tu peon lleg al final. Elige en qu se convierte.</p>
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

      {/* Confirmacin de rendicin */}
      {showResignConfirm && (
        <div className="modal-overlay fade-in" onClick={() => setShowResignConfirm(false)}>
          <div className="modal-card modal-danger" onClick={(e) => e.stopPropagation()}>
            <h2 className="modal-title">Rendirte?</h2>
            <p className="modal-text">
              Si te rindes, la partida ser tuya para el rival. Esta accin no se puede deshacer.
            </p>
            <div style={{ display: 'flex', gap: 'var(--space-3)' }}>
              <button className="modal-btn" onClick={() => setShowResignConfirm(false)}>
                Seguir jugando
              </button>
              <button className="modal-btn modal-btn-primary" onClick={handleResign}>
                Rendirme
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rey capturado: rescate con el Wild */}
      {isKingCaptured && kingCaptureVictim === myColor && (
        <div className="modal-overlay fade-in">
          <div className="modal-card modal-danger">
            <h2 className="modal-title">Te comieron el rey!</h2>
            <p className="modal-text">
              Tienes un Wild guardado. Usalo para resucitar a tu rey y eliminar
              a la pieza que lo captur.
            </p>
            <button className="modal-btn modal-btn-primary" onClick={handleRescueKing}>
              Rescatar rey
            </button>
          </div>
        </div>
      )}

      {isKingCaptured && kingCaptureVictim !== myColor && (
        <div className="modal-overlay fade-in">
          <div className="modal-card">
            <h2 className="modal-title">Comiste el rey!</h2>
            <p className="modal-text">
              El rival tiene un Wild guardado y est decidiendo si rescata a su rey.
            </p>
            <div className="modal-spinner"></div>
          </div>
        </div>
      )}

      {/* Fin de partida */}
      {isFinished && (
        <div className="modal-overlay fade-in">
          <div className={`modal-card ${iWon ? 'modal-win' : 'modal-danger'}`}>
            <img src="/logo-principal.svg" alt="" className="modal-logo" />
            <h2 className="modal-title">{iWon ? 'Victoria!' : 'Derrota'}</h2>
            <p className="modal-text">
              {iWon
                ? 'Capturaste el rey rival y no tena escudo. La partida es tuya.'
                : 'Te comieron el rey y no tenas ningn Wild guardado.'}
            </p>
            <div className="modal-actions">
              <button
                className="modal-btn modal-btn-secondary"
                onClick={() => { soundManager.play('button-click'); navigate(`/analysis/${gameId}`); }}
              >
                <ChartBar size={18} weight="fill" /> Analizar partida
              </button>
              <button
                className="modal-btn modal-btn-primary"
                onClick={() => { soundManager.play('button-click'); navigate('/'); }}
              >
                Volver al inicio
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tablas (stalemate o draw) */}
      {gameState?.phase === 'draw' && (
        <div className="modal-overlay fade-in">
          <div className="modal-card">
            <img src="/logo-principal.svg" alt="" className="modal-logo" />
            <h2 className="modal-title">Tablas!</h2>
            <p className="modal-text">
              No hay movimientos legales y nadie est en jaque. La partida termina en empate.
            </p>
            <div className="modal-actions">
              <button
                className="modal-btn modal-btn-secondary"
                onClick={() => { soundManager.play('button-click'); navigate(`/analysis/${gameId}`); }}
              >
                <ChartBar size={18} weight="fill" /> Analizar partida
              </button>
              <button
                className="modal-btn modal-btn-primary"
                onClick={() => { soundManager.play('button-click'); navigate('/'); }}
              >
                Volver al inicio
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reglas de la variante */}
      {showRules && (
        <div className="modal-overlay fade-in" onClick={() => setShowRules(false)}>
          <div className="modal-card modal-rules" onClick={(e) => e.stopPropagation()}>
            <h2 className="modal-title">Cómo se juega</h2>
            <ul className="rules-list">
              <li>
                <strong>El jaque s importa.</strong> No puedes dejar a tu rey en jaque,
                ni moverlo a una casilla atacada. Si no tienes movimientos legales y
                ests en jaque, es jaque mate y pierdes.
              </li>
              <li>
                <strong>Tambin se gana capturando el rey.</strong> Si comes el rey rival
                y no tiene Wild guardado, la partida es tuya.
              </li>
              <li>
                <strong>La carta manda.</strong> Cada turno sacas una carta del juego y ella
                decide cuntos movimientos de ajedrez haces.
              </li>
              <li><strong>1 a 5:</strong> tantos movimientos como indique el nmero.</li>
              <li>
                <strong>Reverse:</strong> los dos jugadores intercambian de bando.
                Sigues t, pero ya mandas sobre el otro ejrcito (con su escudo y
                sus piezas comidas) y juegas 1 movimiento.
              </li>
              <li><strong>Skip:</strong> pierdes tu turno sin mover.</li>
              <li><strong>+2:</strong> recuperas tus 2 ltimas piezas comidas y pierdes el turno.</li>
              <li>
                <strong>Wild:</strong> se guarda como escudo del rey (solo uno a la vez).
                Si te comen el rey, puedes gastarlo para revivirlo y matar al atacante.
                Sin escudo, pierdes la partida.
              </li>
              <li>
                El resto son reglas de ajedrez normales: coronacin, enroque y captura
                al paso funcionan como siempre.
              </li>
            </ul>
            <button className="modal-btn" onClick={() => setShowRules(false)}>Entendido</button>
          </div>
        </div>
      )}
    </div>
  );
};
