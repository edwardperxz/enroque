import type { Server, Socket } from 'socket.io';
import type { SocketContext } from './context.js';
import { prisma } from '../index.js';
import logger from '../utils/logger.js';
import { createNotification } from '../controllers/notification-controller.js';

export function registerInvites(io: Server, socket: Socket, ctx: SocketContext): void {
  const { connectedUsers, rateLimitCheck } = ctx;

  // Invitación de juego: se guarda como notificación (aparece en la campana aunque el panel
  // esté cerrado o el invitado entre más tarde) y se avisa en tiempo real si está conectado.
  socket.on('game:invite', async (data) => {
    if (!rateLimitCheck('game:invite')) return;
    // El remitente sale del token del socket, nunca de lo que envía el cliente (evita suplantación)
    const fromUserId = (socket as any).userId;
    const fromUsername = (socket as any).username;
    if (!fromUserId) return;
    const { toUserId, roomCode, matchType } = data || {};
    if (typeof toUserId !== 'string' || typeof roomCode !== 'string' || !/^\d{3}$/.test(roomCode)) return;

    try {
      // Solo entre amigos y a una sala que el remitente haya creado
      const [friendship, room] = await Promise.all([
        prisma.friendship.findFirst({
          where: {
            status: 'ACCEPTED',
            OR: [
              { requesterId: fromUserId, receiverId: toUserId },
              { requesterId: toUserId, receiverId: fromUserId },
            ],
          },
        }),
        prisma.gameRoom.findUnique({ where: { roomCode } }),
      ]);
      if (!friendship || !room || room.player1UserId !== fromUserId) return;

      await createNotification(
        toUserId,
        'game_invite',
        `${fromUsername || 'Un amigo'} te invita a una partida`,
        `/rooms/${roomCode}/waiting`
      );

      const targetSocketId = connectedUsers.get(toUserId);
      if (targetSocketId) {
        io.to(targetSocketId).emit('game:invite-received', { fromUserId, fromUsername, roomCode, matchType });
      }
    } catch (error) {
      logger.error('Error al enviar invitación de juego:', error);
    }
  });

  // Invitación aceptada
  socket.on('game:invite-accepted', (data) => {
    const { fromUserId, roomId } = data;
    const targetSocketId = connectedUsers.get(fromUserId);
    if (targetSocketId) {
      io.to(targetSocketId).emit('game:invite-accepted', {
        toUserId: data.toUserId,
        roomId
      });
    }
  });

  // Invitación rechazada
  socket.on('game:invite-declined', (data) => {
    const { fromUserId } = data;
    const targetSocketId = connectedUsers.get(fromUserId);
    if (targetSocketId) {
      io.to(targetSocketId).emit('game:invite-declined', {
        toUserId: data.toUserId
      });
    }
  });
}
