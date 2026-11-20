import type { Server, Socket } from 'socket.io';
import type { SocketContext } from './context.js';
import { prisma } from '../index.js';
import logger from '../utils/logger.js';
import { MAX_MESSAGE_LENGTH } from '../config/constants.js';

export function registerChat(io: Server, socket: Socket, ctx: SocketContext): void {
  const { rateLimitCheck } = ctx;

  // Chat en partida
  socket.on('game:chat', async (data) => {
    if (!rateLimitCheck('game:chat')) return;
    const gameId = data?.gameId;
    const message = data?.message;
    const userId: string | undefined = (socket as any).userId;
    const username: string | undefined = (socket as any).username;
    if (!gameId || typeof gameId !== 'string' || typeof message !== 'string') return;
    // Solo quien está en la sala puede escribir
    if (!socket.rooms.has(`game:${gameId}`)) return;

    // Validar que no esté vacío
    if (!message || !message.trim()) return;

    // Limitar longitud del mensaje
    const truncated = message.trim().slice(0, MAX_MESSAGE_LENGTH);

    try {
      // Persistir en DB
      await prisma.chatMessage.create({
        data: {
          roomId: gameId,
          userId: userId || null,
          username: username || 'Anónimo',
          message: truncated,
        },
      });
    } catch (error) {
      logger.error('Error al guardar mensaje de chat:', error);
    }

    // Emitir a todos en la sala
    io.to(`game:${gameId}`).emit('game:chat', {
      gameId,
      message: truncated,
      username: username || 'Anónimo',
      userId,
      timestamp: new Date(),
    });
  });
}
