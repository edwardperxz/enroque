import type { Server, Socket } from 'socket.io';
import type { SocketContext } from './context.js';
import { prisma } from '../index.js';
import logger from '../utils/logger.js';

export function registerSpectate(io: Server, socket: Socket, _ctx: SocketContext): void {
  // Espectador: unirse a partida como espectador
  socket.on('game:spectate', async (gameId: string) => {
    try {
      const room = await prisma.gameRoom.findUnique({
        where: { id: gameId },
      });

      if (!room) {
        socket.emit('spectate:error', { message: 'Partida no encontrada' });
        return;
      }

      if (room.status !== 'PLAYING') {
        socket.emit('spectate:error', { message: 'La partida no está en curso' });
        return;
      }

      if (!room.allowSpectators) {
        socket.emit('spectate:error', { message: 'Espectadores no permitidos' });
        return;
      }

      socket.join(`game:${gameId}`);
      logger.info(`Socket ${socket.id} se unió como espectador a game:${gameId}`);

      // Enviar estado actual al espectador
      const fullRoom = await prisma.gameRoom.findUnique({
        where: { id: gameId },
        include: {
          moves: { orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }] },
        },
      });

      if (fullRoom) {
        socket.emit('game:state', { gameId, state: fullRoom });
        // Notificar que hay un nuevo espectador
        const spectatorCount = io.sockets.adapter.rooms.get(`game:${gameId}`)?.size ?? 0;
        io.to(`game:${gameId}`).emit('spectator:count', { gameId, count: spectatorCount });
      }
    } catch (error) {
      logger.error('Error al unirse como espectador:', error);
      socket.emit('spectate:error', { message: 'Error al unirse como espectador' });
    }
  });

  // Espectador: salir de partida
  socket.on('game:leave-spectate', (gameId: string) => {
    socket.leave(`game:${gameId}`);
    logger.info(`Socket ${socket.id} salió de espectador de game:${gameId}`);
  });
}
