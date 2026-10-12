import { Router } from 'express';
import { requireAuth } from '../utils/auth.js';
import { joinQueue, leaveQueue, getQueueStatus } from '../controllers/matchmaking-controller.js';

const router = Router();

// Todas las rutas de matchmaking requieren autenticación
router.post('/join', requireAuth, joinQueue);
router.post('/leave', requireAuth, leaveQueue);
router.get('/status', requireAuth, getQueueStatus);

export default router;
