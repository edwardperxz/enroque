import { Router } from 'express';
import { requireAuth } from '../utils/auth.js';
import {
  getTournaments,
  getTournament,
  createTournament,
  joinTournament,
  startTournament,
  startMatch,
  reportMatchResult,
  cancelTournament,
} from '../controllers/tournament-controller.js';

const router = Router();

// Rutas públicas
router.get('/', getTournaments);
router.get('/:id', getTournament);

// Rutas protegidas
router.post('/', requireAuth, createTournament);
router.post('/:id/join', requireAuth, joinTournament);
router.post('/:id/start', requireAuth, startTournament);
router.post('/:id/cancel', requireAuth, cancelTournament);
router.post('/:id/matches/:matchId/start', requireAuth, startMatch);
router.post('/:id/matches/:matchId/result', requireAuth, reportMatchResult);

export default router;
