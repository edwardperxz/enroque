import { Request, Response } from 'express';
import { HTTP_STATUS, errorResponse } from '../utils/http-status.js';
import { prisma, getIO } from '../index.js';
import logger from '../utils/logger.js';

/**
 * GET /api/notifications
 * Returns notifications for authenticated user
 */
export const getNotifications = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    const notifications = await prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    const unreadCount = await prisma.notification.count({
      where: { userId, read: false },
    });

    res.json({
      notifications,
      unreadCount,
    });
  } catch (error: any) {
    logger.error('Error getting notifications:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al obtener notificaciones'));
  }
};

/**
 * POST /api/notifications/:id/read
 * Mark notification as read
 */
export const markAsRead = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    const { id } = req.params;

    await prisma.notification.updateMany({
      where: { id, userId },
      data: { read: true },
    });

    res.json({ success: true });
  } catch (error: any) {
    logger.error('Error marking as read:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al marcar como leída'));
  }
};

/**
 * POST /api/notifications/read-all
 * Mark all notifications as read
 */
export const markAllAsRead = async (req: Request, res: Response) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
    }

    await prisma.notification.updateMany({
      where: { userId, read: false },
      data: { read: true },
    });

    res.json({ success: true });
  } catch (error: any) {
    logger.error('Error marking all as read:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error al marcar todas como leídas'));
  }
};

/**
 * Helper: create notification and emit socket event
 */
export const createNotification = async (
  userId: string,
  type: string,
  message: string,
  link?: string,
): Promise<void> => {
  try {
    await prisma.notification.create({
      data: { userId, type, message, link },
    });

    // Emit socket event if user is online
    const io = getIO();
    const socketId = (await import('../index.js')).connectedUsers.get(userId);
    if (socketId) {
      io.to(socketId).emit('notification:new', { type, message, link });
    }
  } catch (error) {
    logger.error('Error creating notification:', error);
  }
};
