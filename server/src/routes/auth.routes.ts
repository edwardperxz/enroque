import { Router } from 'express';
import {
  register,
  login,
  refresh,
  logout,
  me,
  updateProfile
} from '../controllers/auth-controller.js';
import { requireAuth } from '../utils/auth.js';

const router = Router();

// Rutas públicas
router.post('/register', register);
router.post('/login', login);
router.post('/refresh', refresh);

// Rutas protegidas
router.post('/logout', requireAuth, logout);
router.get('/me', requireAuth, me);
router.put('/profile', requireAuth, updateProfile);

export default router;
