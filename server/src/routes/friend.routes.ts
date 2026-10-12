import { Router } from 'express';
import {
  sendFriendRequest,
  acceptFriendRequest,
  rejectFriendRequest,
  removeFriend,
  getFriendsList,
  getPendingRequests,
  searchUsers,
  updateFriendSettings,
  getFriendSettings
} from '../controllers/friend-controller.js';
import { requireAuth } from '../utils/auth.js';

const router = Router();

// Todas las rutas requieren autenticación
router.post('/request', requireAuth, sendFriendRequest);
router.post('/accept/:id', requireAuth, acceptFriendRequest);
router.post('/reject/:id', requireAuth, rejectFriendRequest);

// Configuración de solicitudes de amistad
router.get('/settings', requireAuth, getFriendSettings);
router.put('/settings', requireAuth, updateFriendSettings);

// GET /requests debe ir ANTES de GET /:id para evitar conflicto de rutas
router.get('/requests', requireAuth, getPendingRequests);

router.get('/', requireAuth, getFriendsList);
router.get('/search', requireAuth, searchUsers);
router.delete('/:id', requireAuth, removeFriend);

export default router;
