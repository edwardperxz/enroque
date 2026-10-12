import { Router } from 'express';
import { requireAuth } from '../utils/auth.js';
import {
  getNotifications,
  markAsRead,
  markAllAsRead,
} from '../controllers/notification-controller.js';

const router = Router();

// Notifications endpoints
router.get('/', requireAuth, getNotifications);
router.post('/:id/read', requireAuth, markAsRead);
router.post('/read-all', requireAuth, markAllAsRead);

export default router;
