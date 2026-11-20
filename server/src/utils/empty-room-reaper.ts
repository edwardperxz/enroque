import type { Server } from 'socket.io';
import { prisma, getIO } from '../index.js';
import logger from './logger.js';
import { onRoomChanged } from '../bot/driver.js';

/** Tiempo que una sala puede quedar sin nadie conectado antes de cerrarse. */
export const EMPTY_ROOM_TIMEOUT_MS = 20_000;

const timers = new Map<string, ReturnType<typeof setTimeout>>();

/** Id de partida a partir del nombre de la sala de socket.io (`game:X`). */
const gameIdOf = (name: string): string | null => {
  const m = /^game:(.+)$/.exec(name);
  return m ? m[1] : null;
};

/**
 * Cierra (ABANDONED) las salas en espera o en juego que se quedan sin ningún
 * socket conectado durante EMPTY_ROOM_TIMEOUT_MS. Si alguien vuelve antes,
 * se cancela el cierre.
 */
export function startEmptyRoomReaper(io: Server): void {
  const adapter = io.of('/').adapter;
  const occupants = (gameId: string) =>
    adapter.rooms.get(`game:${gameId}`)?.size ?? 0;

  adapter.on('join-room', (name: string) => {
    const gameId = gameIdOf(name);
    if (!gameId) return;
    const t = timers.get(gameId);
    if (t) {
      clearTimeout(t);
      timers.delete(gameId);
    }
  });

  adapter.on('delete-room', (name: string) => {
    const gameId = gameIdOf(name);
    if (!gameId || timers.has(gameId) || occupants(gameId) > 0) return;
    timers.set(
      gameId,
      setTimeout(() => {
        timers.delete(gameId);
        if (occupants(gameId) > 0) return;
        void closeRoom(gameId);
      }, EMPTY_ROOM_TIMEOUT_MS),
    );
  });
}

async function closeRoom(gameId: string): Promise<void> {
  try {
    const res = await prisma.gameRoom.updateMany({
      where: { id: gameId, status: { in: ['WAITING', 'PLAYING'] } },
      data: { status: 'ABANDONED', finishedAt: new Date(), endReason: 'INACTIVITY' },
    });
    if (res.count > 0) {
      logger.info(`🧹 Sala ${gameId} cerrada: ${EMPTY_ROOM_TIMEOUT_MS / 1000}s vacía`);
      try {
        const state = await prisma.gameRoom.findUnique({ where: { id: gameId } });
        getIO().to(`game:${gameId}`).emit('game:state', { gameId, state });
      } catch { /* sin io en tests */ }
      onRoomChanged(gameId); // que el rival automático (si lo hay) se suelte
    }
  } catch (error) {
    logger.error(`Error al cerrar la sala vacía ${gameId}:`, error);
  }
}
