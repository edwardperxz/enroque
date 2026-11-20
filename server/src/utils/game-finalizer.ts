import { prisma } from '../index.js';
import { calculateNewRatings } from './elo.js';
import logger from './logger.js';
import { registerOnlineDay } from './day-streak.js';

/**
 * Finaliza una partida y actualiza los ratings de los jugadores
 * Crea el registro en MatchHistory y actualiza los ratings en User
 */
export async function finalizeGame(
  gameId: string,
  winnerId: string | null // null si es tablas
): Promise<void> {
  try {
    // Obtener la sala con información de jugadores
    const room = await prisma.gameRoom.findUnique({
      where: { id: gameId },
      include: {
        moves: {
          orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }]
        }
      }
    });

    if (!room) {
      logger.error(`Sala ${gameId} no encontrada al finalizar partida`);
      return;
    }

    // Solo las partidas de emparejamiento cambian el rating; las privadas entre dos
    // cuentas también quedan en el historial (para poder abrir su análisis), sin ELO.
    const rated = room.matchType === 'MATCHMAKED';
    // Las unranked tampoco cambian el ELO, pero cuentan para desbloquear las ranked.
    const unranked = room.matchType === 'UNRANKED';

    // Solo procesar si ambos jugadores tienen userId (partidas entre usuarios)
    if (!room.player1UserId || !room.player2UserId) {
      logger.info(`Partida ${gameId} es contra IA o anónima, no se actualizan ratings`);
      return;
    }

    // Obtener ratings actuales de ambos jugadores
    const player1 = await prisma.user.findUnique({
      where: { id: room.player1UserId },
      select: { rating: true, ratingPeak: true }
    });

    const player2 = await prisma.user.findUnique({
      where: { id: room.player2UserId },
      select: { rating: true, ratingPeak: true }
    });

    if (!player1 || !player2) {
      logger.error(`No se pudieron obtener los ratings para la partida ${gameId}`);
      return;
    }

    // Calcular nuevos ratings (sin cambio en partidas no puntuadas)
    const { ratingChange1, ratingChange2, newRating1, newRating2 } = rated
      ? calculateNewRatings(player1.rating, player2.rating, winnerId, room.player1UserId, room.player2UserId)
      : { ratingChange1: 0, ratingChange2: 0, newRating1: player1.rating, newRating2: player2.rating };

    // Una partida solo se registra una vez (roomId es único en el historial)
    const alreadyRecorded = await prisma.matchHistory.findUnique({ where: { roomId: gameId } });
    if (alreadyRecorded) return;

    // Calcular duración de la partida
    const startTime = room.startedAt || room.createdAt;
    const endTime = new Date();
    const duration = Math.floor((endTime.getTime() - startTime.getTime()) / 1000); // en segundos

    // Contar movimientos
    const movesCount = room.moves?.length || 0;

    // Crear registro en MatchHistory
    await prisma.matchHistory.create({
      data: {
        roomId: gameId,
        player1Id: room.player1UserId,
        player2Id: room.player2UserId,
        winnerId: winnerId,
        result: winnerId === null ? 'DRAW' : (winnerId === room.player1UserId ? 'WIN' : 'LOSS'),
        player1Rating: player1.rating,
        player2Rating: player2.rating,
        ratingChange1: ratingChange1,
        ratingChange2: ratingChange2,
        movesCount: movesCount,
        duration: duration,
        playedAt: endTime
      }
    });

    // Racha de días: la partida online cuenta para los dos jugadores
    await Promise.all([registerOnlineDay(room.player1UserId, endTime), registerOnlineDay(room.player2UserId, endTime)]);

    // Actualizar ratings de ambos jugadores
    await prisma.user.update({
      where: { id: room.player1UserId },
      data: {
        rating: newRating1,
        ratingPeak: Math.max(player1.ratingPeak, player1.rating, newRating1), // El pico histórico nunca baja
        gamesPlayed: { increment: 1 },
        unrankedPlayed: unranked ? { increment: 1 } : undefined,
        gamesWon: winnerId === room.player1UserId ? { increment: 1 } : undefined,
        gamesLost: winnerId === room.player2UserId ? { increment: 1 } : undefined,
      }
    });

    await prisma.user.update({
      where: { id: room.player2UserId },
      data: {
        rating: newRating2,
        ratingPeak: Math.max(player2.ratingPeak, player2.rating, newRating2), // El pico histórico nunca baja
        gamesPlayed: { increment: 1 },
        unrankedPlayed: unranked ? { increment: 1 } : undefined,
        gamesWon: winnerId === room.player2UserId ? { increment: 1 } : undefined,
        gamesLost: winnerId === room.player1UserId ? { increment: 1 } : undefined,
      }
    });

    logger.info(
      `Partida ${gameId} finalizada. ` +
      `Jugador 1: ${player1.rating} → ${newRating1} (${ratingChange1 > 0 ? '+' : ''}${ratingChange1}). ` +
      `Jugador 2: ${player2.rating} → ${newRating2} (${ratingChange2 > 0 ? '+' : ''}${ratingChange2}).`
    );

  } catch (error) {
    logger.error('Error al finalizar partida y actualizar ratings:', error);
  }
}

// ---------- Fin de partida ----------
export const parseJson = (raw: unknown): any => {
  if (typeof raw !== 'string') return null;
  try { return JSON.parse(raw); } catch { return null; }
};

/**
 * Asiento (1 = creador de la sala, 2 = rival) que controla un color ahora mismo.
 * Cada Reverse intercambia los ejércitos, así que el color inicial no basta.
 */
export const seatControlling = (room: any, color: string, colorSwapped: boolean): 1 | 2 => {
  const p1Start = String(room.player1Color || 'WHITE').toUpperCase() === 'BLACK' ? 'BLACK' : 'WHITE';
  const p1Now = colorSwapped ? (p1Start === 'WHITE' ? 'BLACK' : 'WHITE') : p1Start;
  return String(color).toUpperCase() === p1Now ? 1 : 2;
};

export const seatPlayerId = (room: any, seat: 1 | 2): string | null =>
  seat === 1 ? (room.player1UserId || room.player1Id || null) : (room.player2UserId || room.player2Id || null);

/**
 * Si el estado que envía el cliente dice que la partida terminó (jaque mate, rey
 * capturado sin escudo, tablas), se cierra también en el servidor: estado
 * FINISHED, ganador, historial y rating. Antes solo se cerraba al rendirse, y el
 * resto de partidas quedaban «en curso» y el análisis las daba por tablas.
 */
export const finishIfOver = async (gameId: string, boardState: unknown): Promise<void> => {
  const state = parseJson(boardState);
  const phase = state?.phase;
  if (phase !== 'finished' && phase !== 'draw') return;

  const room = await prisma.gameRoom.findUnique({ where: { id: gameId } });
  if (!room || room.status !== 'PLAYING') return;

  let winnerId: string | null = null;
  if (phase === 'finished' && (state.winner === 'white' || state.winner === 'black')) {
    winnerId = seatPlayerId(room, seatControlling(room, state.winner, !!state.colorSwapped));
  }

  // Solo la primera notificación cierra la partida (pueden llegar dos casi a la vez).
  const closed = await prisma.gameRoom.updateMany({
    where: { id: gameId, status: 'PLAYING' },
    data: { status: 'FINISHED', winnerId, finishedAt: new Date() },
  });
  if (closed.count > 0) {
    await finalizeGame(gameId, winnerId);
    logger.info(`Partida ${gameId} terminada (${phase}) · ganador: ${winnerId ?? 'tablas'}`);
  }
};
