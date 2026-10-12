/**
 * Constantes de configuración del servidor.
 *
 * Centraliza valores que antes estaban como literals o números mágicos
 * dispersos en controllers y en index.ts.
 */

// ─── Server Config ────────────────────────────────────────────────────────────
export const DEFAULT_PORT = 3000;
export const DEFAULT_CLIENT_URL = 'http://localhost:5173';

// ─── Room Status ──────────────────────────────────────────────────────────────
export const ROOM_STATUS = {
  WAITING: 'WAITING',
  PLAYING: 'PLAYING',
  FINISHED: 'FINISHED',
} as const;

// ─── Socket.IO Config ─────────────────────────────────────────────────────────
export const SOCKET_IO_PING_TIMEOUT = 60000;
export const SOCKET_IO_PING_INTERVAL = 10000;
export const SOCKET_IO_CONNECT_TIMEOUT = 10000;

// ─── Game Limits ──────────────────────────────────────────────────────────────
export const MAX_MESSAGE_LENGTH = 500;
export const ROOM_CODE_MIN = 100;
export const ROOM_CODE_MAX = 999;

// ─── Token Expiry ─────────────────────────────────────────────────────────────
export const ACCESS_TOKEN_EXPIRY = '15m';
export const REFRESH_TOKEN_EXPIRY = '7d';
export const REFRESH_TOKEN_DAYS = 7;

// ─── Cache Config ─────────────────────────────────────────────────────────────
export const CACHE_MAX_ENTRIES = 200;
export const CACHE_DEFAULT_TTL = 60;

// ─── Auth Config ──────────────────────────────────────────────────────────────
export const BCRYPT_ROUNDS = 10;
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;
export const PASSWORD_MIN_LENGTH = 6;
