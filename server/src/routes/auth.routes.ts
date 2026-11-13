import { Router } from 'express';
import {
  register,
  login,
  refresh,
  logout,
  me,
  updateProfile,
  forgotPassword,
  resetPassword,
  checkResetToken,
  usernameAvailable,
} from '../controllers/auth-controller.js';
import { requireAuth } from '../utils/auth.js';

const router = Router();

// Rutas públicas
router.post('/register', register);
router.get('/username-available', usernameAvailable);
router.post('/login', login);
router.post('/refresh', refresh);
router.post('/forgot-password', forgotPassword);
router.get('/reset-password/check', checkResetToken);
router.post('/reset-password', resetPassword);

// Rutas protegidas
router.post('/logout', requireAuth, logout);
router.get('/me', requireAuth, me);
router.put('/profile', requireAuth, updateProfile);

export default router;
