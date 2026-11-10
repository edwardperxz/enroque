import { Router } from 'express';
import { requireAuth } from '../utils/auth.js';
import {
  getMyProfile,
  updateMyProfile,
  getRankings,
  getPublicProfile,
  getMatchHistory,
  getGameAnalysis,
  getOnlineUsers,
} from '../controllers/user-controller.js';

const router = Router();

// Profile endpoints
router.get('/me', requireAuth, getMyProfile);
router.put('/me', requireAuth, updateMyProfile);
router.get('/me/history', requireAuth, getMatchHistory);
router.get('/rankings', getRankings);
// Online users (antes de '/:id' para que no lo capture el parámetro)
router.get('/online', getOnlineUsers);
router.get('/:id', getPublicProfile);

// Game analysis (public — anyone can view analysis of a completed game)
router.get('/game/:id/analysis', getGameAnalysis);


export default router;
