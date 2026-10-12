import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma, getIO, connectedUsers } from '../index.js';
import { createNotification } from './notification-controller.js';
import { HTTP_STATUS, errorResponse } from '../utils/http-status.js';
import logger from '../utils/logger.js';

// Esquema de validación para enviar solicitud
const sendRequestSchema = z.object({
  receiverUsername: z.string().min(1, 'El nombre de usuario del receptor es requerido')
});

/**
 * POST /api/friends/request
 * Enviar solicitud de amistad
 */
export async function sendFriendRequest(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
      return;
    }

    const validation = sendRequestSchema.safeParse(req.body);
    if (!validation.success) {
      res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Datos inválidos', validation.error.errors));
      return;
    }

    const { receiverUsername } = validation.data;
    const requesterId = req.user.userId;

    // No puedes enviarte solicitud a ti mismo
    if (receiverUsername === req.user.username) {
      res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('No puedes enviarte una solicitud a ti mismo'));
      return;
    }

    // Buscar receptor
    const receiver = await prisma.user.findUnique({
      where: { username: receiverUsername },
      select: { id: true, allowFriendRequests: true }
    });

    if (!receiver) {
      res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Usuario no encontrado'));
      return;
    }

    // Verificar si el receptor permite solicitudes de amistad
    if (!receiver.allowFriendRequests) {
      res.status(HTTP_STATUS.FORBIDDEN).json(errorResponse('Este usuario no acepta solicitudes de amistad'));
      return;
    }

    // Verificar que no exista ya una solicitud en cualquier dirección
    const existingFriendship = await prisma.friendship.findFirst({
      where: {
        OR: [
          { requesterId, receiverId: receiver.id },
          { requesterId: receiver.id, receiverId: requesterId }
        ]
      }
    });

    if (existingFriendship) {
      if (existingFriendship.status === 'ACCEPTED') {
        res.status(HTTP_STATUS.CONFLICT).json(errorResponse('Ya son amigos'));
      } else if (existingFriendship.status === 'PENDING') {
        res.status(HTTP_STATUS.CONFLICT).json(errorResponse('Ya existe una solicitud de amistad pendiente'));
      } else {
        res.status(HTTP_STATUS.CONFLICT).json(errorResponse('Ya existe una solicitud de amistad'));
      }
      return;
    }

    // Crear solicitud de amistad
    const friendship = await prisma.friendship.create({
      data: {
        requesterId,
        receiverId: receiver.id,
        status: 'PENDING'
      },
      include: {
        requester: {
          select: { id: true, username: true, rating: true }
        },
        receiver: {
          select: { id: true, username: true, rating: true }
        }
      }
    });

    // Notificar al receptor via WebSocket
    const io = getIO();
    const receiverSocketId = connectedUsers.get(receiver.id);
    if (receiverSocketId) {
      io.to(receiverSocketId).emit('friends:request-received', {
        friendshipId: friendship.id,
        fromUserId: requesterId,
        fromUsername: friendship.requester.username,
        fromRating: friendship.requester.rating
      });
    }

    // Crear notificación de solicitud de amistad
    await createNotification(
      receiver.id,
      'friend_request',
      `${friendship.requester.username} te envió una solicitud de amistad`,
      '/friends'
    );

    res.status(HTTP_STATUS.CREATED).json({
      message: 'Solicitud de amistad enviada',
      friendship: {
        id: friendship.id,
        requester: friendship.requester,
        receiver: friendship.receiver,
        status: friendship.status,
        createdAt: friendship.createdAt
      }
    });
  } catch (error) {
    logger.error('Error en sendFriendRequest:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * POST /api/friends/accept/:id
 * Aceptar solicitud de amistad
 */
export async function acceptFriendRequest(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
      return;
    }

    const friendshipId = req.params.id;

    const friendship = await prisma.friendship.findUnique({
      where: { id: friendshipId },
      include: {
        requester: { select: { id: true, username: true, rating: true } },
        receiver: { select: { id: true, username: true, rating: true } }
      }
    });

    if (!friendship) {
      res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Solicitud de amistad no encontrada'));
      return;
    }

    // Verificar que el usuario actual sea el receptor
    if (friendship.receiverId !== req.user.userId) {
      res.status(HTTP_STATUS.FORBIDDEN).json(errorResponse('No tienes permiso para aceptar esta solicitud'));
      return;
    }

    if (friendship.status !== 'PENDING') {
      res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Esta solicitud ya ha sido procesada'));
      return;
    }

    const updatedFriendship = await prisma.friendship.update({
      where: { id: friendshipId },
      data: { status: 'ACCEPTED' },
      include: {
        requester: { select: { id: true, username: true, rating: true } },
        receiver: { select: { id: true, username: true, rating: true } }
      }
    });

    res.json({
      message: 'Solicitud de amistad aceptada',
      friendship: {
        id: updatedFriendship.id,
        requester: updatedFriendship.requester,
        receiver: updatedFriendship.receiver,
        status: updatedFriendship.status,
        createdAt: updatedFriendship.createdAt
      }
    });

    // Notificar al requester que su solicitud fue aceptada
    const io = getIO();
    const requesterSocketId = connectedUsers.get(friendship.requesterId);
    if (requesterSocketId) {
      io.to(requesterSocketId).emit('friends:request-accepted', {
        toUserId: friendship.receiverId,
        toUsername: friendship.receiver.username,
      });
    }

    await createNotification(
      friendship.requesterId,
      'friend_accepted',
      `${friendship.receiver.username} aceptó tu solicitud de amistad`,
      '/friends'
    );
  } catch (error) {
    logger.error('Error en acceptFriendRequest:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * POST /api/friends/reject/:id
 * Rechazar solicitud de amistad
 */
export async function rejectFriendRequest(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
      return;
    }

    const friendshipId = req.params.id;

    const friendship = await prisma.friendship.findUnique({
      where: { id: friendshipId }
    });

    if (!friendship) {
      res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Solicitud de amistad no encontrada'));
      return;
    }

    // Verificar que el usuario actual sea el receptor
    if (friendship.receiverId !== req.user.userId) {
      res.status(HTTP_STATUS.FORBIDDEN).json(errorResponse('No tienes permiso para rechazar esta solicitud'));
      return;
    }

    if (friendship.status !== 'PENDING') {
      res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Esta solicitud ya ha sido procesada'));
      return;
    }

    // Eliminar la solicitud
    await prisma.friendship.delete({
      where: { id: friendshipId }
    });

    res.json({ message: 'Solicitud de amistad rechazada' });
  } catch (error) {
    logger.error('Error en rejectFriendRequest:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * DELETE /api/friends/:id
 * Eliminar amistad
 */
export async function removeFriend(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
      return;
    }

    const friendshipId = req.params.id;
    const userId = req.user.userId;

    // Buscar la amistad (el usuario puede ser requester o receiver)
    const friendship = await prisma.friendship.findUnique({
      where: { id: friendshipId }
    });

    if (!friendship) {
      res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Amistad no encontrada'));
      return;
    }

    // Verificar que el usuario actual sea parte de la amistad
    if (friendship.requesterId !== userId && friendship.receiverId !== userId) {
      res.status(HTTP_STATUS.FORBIDDEN).json(errorResponse('No tienes permiso para eliminar esta amistad'));
      return;
    }

    await prisma.friendship.delete({
      where: { id: friendshipId }
    });

    res.json({ message: 'Amistad eliminada' });
  } catch (error) {
    logger.error('Error en removeFriend:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * GET /api/friends/
 * Obtener lista de amigos
 */
export async function getFriendsList(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
      return;
    }

    const userId = req.user.userId;

    const friendships = await prisma.friendship.findMany({
      where: {
        AND: {
          status: 'ACCEPTED'
        },
        OR: [
          { requesterId: userId },
          { receiverId: userId }
        ]
      },
      include: {
        requester: {
          select: { id: true, username: true, rating: true, gamesPlayed: true, gamesWon: true, gamesLost: true }
        },
        receiver: {
          select: { id: true, username: true, rating: true, gamesPlayed: true, gamesWon: true, gamesLost: true }
        }
      },
      orderBy: { updatedAt: 'desc' }
    });

    // Construir la lista de amigos incluyendo solo la info del amigo (no del usuario actual)
    const friends = friendships.map(f => {
      const isRequester = f.requesterId === userId;
      return {
        id: f.id,
        friend: isRequester ? f.receiver : f.requester,
        status: f.status,
        acceptedAt: f.updatedAt
      };
    });

    res.json({ friends });
  } catch (error) {
    logger.error('Error en getFriendsList:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * GET /api/friends/requests
 * Obtener solicitudes pendientes recibidas
 */
export async function getPendingRequests(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
      return;
    }

    const userId = req.user.userId;

    const pendingRequests = await prisma.friendship.findMany({
      where: {
        receiverId: userId,
        status: 'PENDING'
      },
      include: {
        requester: {
          select: { id: true, username: true, rating: true, gamesPlayed: true, gamesWon: true, gamesLost: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    });

    const requests = pendingRequests.map(r => ({
      id: r.id,
      requester: r.requester,
      status: r.status,
      createdAt: r.createdAt
    }));

    res.json({ requests });
  } catch (error) {
    logger.error('Error en getPendingRequests:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * GET /api/friends/search?q=username
 * Buscar usuarios por nombre de usuario
 */
export async function searchUsers(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
      return;
    }

    const query = req.query.q as string;

    if (!query || query.length < 1) {
      res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Se requiere un término de búsqueda'));
      return;
    }

    const userId = req.user.userId;

    // Obtener IDs de usuarios que ya son amigos
    const existingFriendships = await prisma.friendship.findMany({
      where: {
        OR: [
          { requesterId: userId, status: 'ACCEPTED' },
          { receiverId: userId, status: 'ACCEPTED' }
        ]
      }
    });

    const friendIds = new Set<string>();
    existingFriendships.forEach(f => {
      friendIds.add(f.requesterId);
      friendIds.add(f.receiverId);
    });
    friendIds.delete(userId); // quitarse a sí mismo

    // Buscar usuarios que coincidan con el username (case-insensitive directamente en Prisma)
    const users = await prisma.user.findMany({
      where: {
        username: { contains: query, mode: 'insensitive' }
      },
      select: {
        id: true,
        username: true,
        rating: true,
        gamesPlayed: true,
        gamesWon: true,
        gamesLost: true
      }
    });

    // Filtrar: excluir al usuario actual y excluir ya amigos
    const filtered = users.filter(u => {
      if (u.id === userId) return false;
      if (friendIds.has(u.id)) return false;
      return true;
    });

    res.json({ users: filtered });
  } catch (error) {
    logger.error('Error en searchUsers:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * PUT /api/friends/settings
 * Actualizar configuración de solicitudes de amistad
 */
export async function updateFriendSettings(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
      return;
    }

    const { allowFriendRequests } = req.body;

    if (typeof allowFriendRequests !== 'boolean') {
      res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Datos inválidos'));
      return;
    }

    const userId = req.user.userId;

    // Actualizar configuración
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: { allowFriendRequests },
      select: { id: true, username: true, allowFriendRequests: true }
    });

    res.json({
      message: 'Configuración actualizada',
      user: updatedUser
    });
  } catch (error) {
    logger.error('Error en updateFriendSettings:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * GET /api/friends/settings
 * Obtener configuración de solicitudes de amistad
 */
export async function getFriendSettings(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
      return;
    }

    const userId = req.user.userId;

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, allowFriendRequests: true }
    });

    if (!user) {
      res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Usuario no encontrado'));
      return;
    }

    res.json({ allowFriendRequests: user.allowFriendRequests });
  } catch (error) {
    logger.error('Error en getFriendSettings:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}
