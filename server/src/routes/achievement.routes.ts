import { Router } from 'express';
import { requireAuth } from '../utils/auth.js';
import { getMyAchievements, checkAchievements } from '../controllers/achievement-controller.js';

const router = Router();

router.get('/me/achievements', requireAuth, getMyAchievements);
router.post('/me/achievements/check', requireAuth, checkAchievements);

export default router;
