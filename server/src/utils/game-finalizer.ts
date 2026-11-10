import { prisma } from '../index.js';
import { calculateNewRatings } from './elo.js';
import logger from './logger.js';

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
          orderBy: { moveNumber: 'asc' }
        }
      }
    });

    if (!room) {
      logger.error(`Sala ${gameId} no encontrada al finalizar partida`);
      return;
    }

    // Solo aplicar ELO en partidas multijugador (MATCHMAKED)
    if (room.matchType !== 'MATCHMAKED') {
      logger.info(`Partida ${gameId} es ${room.matchType}, no se actualizan ratings ELO`);
      return;
    }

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

    // Calcular nuevos ratings
    const { ratingChange1, ratingChange2, newRating1, newRating2 } = calculateNewRatings(
      player1.rating,
      player2.rating,
      winnerId,
      room.player1UserId,
      room.player2UserId
    );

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

    // Actualizar ratings de ambos jugadores
    await prisma.user.update({
      where: { id: room.player1UserId },
      data: {
        rating: newRating1,
        ratingPeak: Math.max(player1.ratingPeak, player1.rating, newRating1), // El pico histórico nunca baja
        gamesPlayed: { increment: 1 },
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
