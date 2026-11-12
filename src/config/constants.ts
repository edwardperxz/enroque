/**
 * Constantes centralizadas del juego ENROQUE.
 *
 * Este archivo unifica valores que antes estaban dispersos como string literals
 * o números mágicos en múltiples componentes y servicios.
 *
 * Los tipos de dominio (PlayerColor, GamePhase, MoveQuality, CardColor, CardType)
 * se importan desde sus módulos de dominio como única fuente de verdad.
 */

import type { PlayerColor, GamePhase, MoveQuality } from '../core/game-state';
import type { CardColor, CardType } from '../cards/card';

// ─── Game Phase ───────────────────────────────────────────────────────────────
export const GAME_PHASE: Record<string, GamePhase> = {
  PLAYING: 'playing',
  FINISHED: 'finished',
  DRAW: 'draw',
  KING_CAPTURED: 'king-captured',
} as const;

// ─── Player Color ─────────────────────────────────────────────────────────────
export const PLAYER_COLOR: Record<string, PlayerColor> = {
  WHITE: 'white',
  BLACK: 'black',
} as const;

// ─── Room Status ──────────────────────────────────────────────────────────────
export const ROOM_STATUS = {
  WAITING: 'WAITING',
  PLAYING: 'PLAYING',
  FINISHED: 'FINISHED',
} as const;

export type RoomStatus = (typeof ROOM_STATUS)[keyof typeof ROOM_STATUS];

// ─── Connection Status ────────────────────────────────────────────────────────
export const CONNECTION_STATUS = {
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  DISCONNECTED: 'disconnected',
} as const;

// ─── Move Quality ─────────────────────────────────────────────────────────────
export const MOVE_QUALITY: Record<string, MoveQuality> = {
  BOOK: 'book',
  GOOD: 'good',
  REGULAR: 'regular',
  MISTAKE: 'mistake',
} as const;

// ─── Card Color ───────────────────────────────────────────────────────────────
export const CARD_COLOR: Record<string, CardColor> = {
  RED: 'red',
  BLUE: 'blue',
  GREEN: 'green',
  YELLOW: 'yellow',
} as const;

// ─── Card Type ────────────────────────────────────────────────────────────────
export const CARD_TYPE: Record<string, CardType> = {
  NUMBER: 'number',
  REVERSE: 'reverse',
  SKIP: 'skip',
  DRAW_TWO: 'draw-two',
  WILD: 'wild',
} as const;

// ─── Socket / Network Timeouts ────────────────────────────────────────────────
export const TIMEOUTS = {
  /** Número máximo de intentos de reconexión del socket */
  SOCKET_RECONNECT_ATTEMPTS: 10,
  /** Delay inicial entre reconexiones (ms) */
  SOCKET_RECONNECT_DELAY: 500,
  /** Delay máximo entre reconexiones (ms) */
  SOCKET_RECONNECT_DELAY_MAX: 2000,
  /** Timeout de conexión del socket (ms) */
  SOCKET_CONNECT_TIMEOUT: 10000,
  /** Timeout para esperar ACK del servidor (ms) — usado en sendMove, sendPlayCard, sendUpdate */
  SOCKET_ACK_TIMEOUT: 5000,
  /** Ping timeout de Socket.IO en el servidor (ms) */
  SOCKET_IO_PING_TIMEOUT: 60000,
  /** Intervalo de ping de Socket.IO en el servidor (ms) */
  SOCKET_IO_PING_INTERVAL: 10000,
  /** Connect timeout de Socket.IO en el servidor (ms) */
  SOCKET_IO_CONNECT_TIMEOUT: 10000,
} as const;

// ─── UI Feedback Timers ──────────────────────────────────────────────────────
export const UI_TIMERS = {
  /** Duración del feedback visual al copiar al portapapeles (ms) */
  COPY_FEEDBACK_MS: 2000,
  /** Duración del feedback visual al guardar configuración (ms) */
  SAVE_FEEDBACK_MS: 1500,
  /** Delay antes de redirigir tras error de partida (ms) */
  ERROR_REDIRECT_DELAY: 3000,
  /** Intervalo de polling de notificaciones pendientes (ms) */
  NOTIFICATION_POLL_INTERVAL: 30000,
  /** Intervalo de polling de notificaciones generales (ms) */
  NOTIFICATION_GENERAL_POLL_INTERVAL: 60000,
} as const;

// ─── AI Animation Timers ──────────────────────────────────────────────────────
export const AI_TIMERS = {
  /** Delay antes de que la IA comience su turno (ms) */
  AI_TURN_START_DELAY: 1500,
  /** Delay para animaciones de cartas especiales de la IA (ms) */
  AI_CARD_DELAY: 800,
  /** Delay entre movimientos individuales de la IA en turnos múltiples (ms) */
  AI_INTER_MOVE_DELAY: 1200,
  /** Delay alternativo para el último movimiento de la IA (ms) */
  AI_FINAL_MOVE_DELAY: 800,
  /** Delay antes de que la IA intente rescatar al rey (ms) */
  AI_KING_RESCUE_DELAY: 1000,
} as const;

// ─── Game Logic Constants ─────────────────────────────────────────────────────
export const GAME_CONSTANTS = {
  /** Movimientos que concede una carta Reverse */
  REVERSE_MOVES: 1,
  /** Movimientos por defecto cuando el mazo está vacío */
  FALLBACK_MOVES: 1,
  /** Movimientos que concede una carta Wild */
  WILD_CARD_MOVES: 2,
  /** Piezas que restaura una carta +2 */
  DRAW_TWO_RESTORE: 2,
  /** Longitud máxima de mensajes de chat */
  MAX_MESSAGE_LENGTH: 500,
  /** Tiempo límite de turno en segundos (3 minutos) */
  TURN_TIME_LIMIT_SECONDS: 180,
  /** Rango de códigos de sala (100-999) */
  ROOM_CODE_MIN: 100,
  ROOM_CODE_MAX: 999,
} as const;

// ─── Board Constants ──────────────────────────────────────────────────────────
export const BOARD_CONSTANTS = {
  /** Archivo mínimo del tablero */
  MIN_FILE: 'a',
  /** Archivo máximo del tablero */
  MAX_FILE: 'h',
  /** Rango mínimo del tablero */
  MIN_RANK: 1,
  /** Rango máximo del tablero */
  MAX_RANK: 8,
  /** Offset para flip de posición (file + rank) */
  FLIP_OFFSET: 9,
  /** Casillas centrales del tablero */
  CENTER_SQUARES: ['d4', 'd5', 'e4', 'e5'],
  /** Rangos iniciales de piezas por color */
  STARTING_RANKS: {
    white: { back: 1, pawn: 2 },
    black: { back: 8, pawn: 7 },
  },
} as const;

// ─── Service URLs (usar con import.meta.env) ──────────────────────────────────
/**
 * Helper para obtener la URL base de la API.
 * Prioridad: VITE_API_URL > /api (proxy de Vite)
 */
export function getApiUrl(): string {
  return import.meta.env.VITE_API_URL || '/api';
}

/**
 * Helper para obtener la URL del socket.
 * Prioridad: VITE_SOCKET_URL > VITE_API_URL (sin /api) > localhost fallback
 */
export function getSocketUrl(): string {
  if (import.meta.env.VITE_SOCKET_URL) return import.meta.env.VITE_SOCKET_URL;
  const apiUrl = import.meta.env.VITE_API_URL;
  if (apiUrl && /^https?:\/\//.test(apiUrl)) return apiUrl.replace(/\/api\/?$/, '');
  // Mismo origen, como la API ('/api'): en desarrollo pasa por el proxy /socket.io de Vite
  // (que respeta VITE_API_TARGET) y en producción va al propio dominio.
  if (typeof window !== 'undefined' && window.location?.origin) return window.location.origin;
  return 'http://localhost:3000';
}
