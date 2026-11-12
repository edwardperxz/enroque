import api from './api';
import { socketService } from './socketService';

export interface MatchmakingStatus {
  inQueue: boolean;
  queueSize: number;
  rating?: number;
  joinedAt?: number;
}

export interface MatchFoundData {
  roomId: string;
  roomCode: string;
  yourColor: 'WHITE' | 'BLACK';
  opponentUsername: string;
  opponentRating: number;
}

/**
 * Unirse a la cola de matchmaking (REST)
 */
export async function joinMatchmaking(): Promise<{ status: string; opponent?: string }> {
  const response = await api.post('/matchmaking/join');
  return response.data;
}

/**
 * Salir de la cola de matchmaking (REST)
 */
export async function leaveMatchmaking(): Promise<void> {
  await api.post('/matchmaking/leave');
}

/**
 * Obtener estado actual de la cola (REST)
 */
export async function getMatchmakingStatus(): Promise<MatchmakingStatus> {
  const response = await api.get('/matchmaking/status');
  return response.data;
}

/**
 * Unirse a la cola por WebSocket (tiempo real)
 */
/** Última petición de entrada a la cola (evita mandarla dos veces seguidas). */
let lastJoinAt = 0;

export function joinMatchmakingWS(userId: string, username: string, rating: number) {
  // En desarrollo la página se monta dos veces y ambas piden entrar: la segunda
  // llegaba tras el emparejamiento y volvía a meter al jugador en la cola.
  const now = Date.now();
  if (now - lastJoinAt < 1000) return;
  lastJoinAt = now;
  socketService.send('matchmaking:join', { userId, username, rating });
}

/**
 * Salir de la cola por WebSocket
 */
export function leaveMatchmakingWS(userId: string) {
  socketService.send('matchmaking:leave', { userId });
}

/**
 * Registrar listener para match encontrado
 */
export function onMatchFound(callback: (data: MatchFoundData) => void) {
  socketService.on('matchmaking:match-found', callback);
}

/**
 * Registrar listener para encolado
 */
export function onQueued(callback: (data: { position: number; rating: number }) => void) {
  socketService.on('matchmaking:queued', callback);
}

/**
 * Registrar listener para salida de cola
 */
export function onLeft(callback: (data: { message: string }) => void) {
  socketService.on('matchmaking:left', callback);
}

/**
 * Registrar listener para error
 */
export function onMMError(callback: (data: { error: string }) => void) {
  socketService.on('matchmaking:error', callback);
}

const MM_EVENTS = ['matchmaking:match-found', 'matchmaking:queued', 'matchmaking:left', 'matchmaking:error'];

/**
 * Remover todos los listeners de matchmaking
 */
export function offMatchmaking() {
  MM_EVENTS.forEach(event => {
    // Clear all listeners for these events by replacing the internal map entry
    socketService.offAll(event);
  });
}
