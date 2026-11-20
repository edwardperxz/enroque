import { prisma } from '../index.js';
import logger from './logger.js';
import { TURN_TIME_LIMIT_MS, processTurnTimeout } from './game-actions.js';

const SWEEP_INTERVAL_MS = 5_000;

let busy = false;

async function expireTurns(): Promise<void> {
  const rooms = await prisma.gameRoom.findMany({
    where: { status: 'PLAYING', turnStartedAt: { lt: new Date(Date.now() - TURN_TIME_LIMIT_MS) } },
    select: { id: true, currentTurn: true },
  });
  for (const room of rooms) {
    try {
      await processTurnTimeout({ gameId: room.id, playerColor: room.currentTurn });
    } catch (error) {
      logger.error(`Error al vencer el turno de la sala ${room.id}:`, error);
    }
  }
}

/** Barrido periódico: vence turnos agotados. */
export function startGameSweeper(): void {
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await expireTurns();
    } catch (error) {
      logger.error('Error en game-sweeper:', error);
    } finally {
      busy = false;
    }
  }, SWEEP_INTERVAL_MS);
  timer.unref();
}
