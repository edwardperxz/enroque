import { Router, type NextFunction, type Request, type Response } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { z } from 'zod';
import { prisma } from '../index.js';
import logger from '../utils/logger.js';
import {
  DUMMY_HASH,
  audit,
  clientIp,
  hashPassword,
  hashToken,
  newSessionToken,
  passwordProblem,
  verifyPassword,
} from './security.js';

const isProd = process.env.NODE_ENV === 'production';
/** __Host-: solo HTTPS, sin Domain y con Path=/ → la cookie no sale de este subdominio. */
export const ADMIN_COOKIE = isProd ? '__Host-enroque_admin' : 'enroque_admin';
const SESSION_TTL_MS = 8 * 60 * 60 * 1000; // 8 horas
const MAX_FAILED = 5; // intentos antes de bloquear la cuenta
const LOCK_MS = 15 * 60 * 1000;

export interface AdminContext {
  id: string;
  username: string;
  mustChangePassword: boolean;
  sessionId: string;
}

const cookieOptions = () => ({
  httpOnly: true,
  secure: isProd,
  sameSite: 'strict' as const,
  path: '/',
});

/** Comprueba la cookie de sesión y deja el administrador en req.admin. */
export async function loadAdmin(req: Request): Promise<AdminContext | null> {
  const token = req.cookies?.[ADMIN_COOKIE];
  if (typeof token !== 'string' || token.length < 20) return null;
  const session = await prisma.adminSession.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { admin: true },
  });
  if (!session || session.expiresAt < new Date()) return null;
  return {
    id: session.admin.id,
    username: session.admin.username,
    mustChangePassword: session.admin.mustChangePassword,
    sessionId: session.id,
  };
}

/** Exige sesión. Mientras la contraseña inicial no se cambie, solo se permite cambiarla. */
export function requireAdmin(allowPendingPasswordChange = false) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const admin = await loadAdmin(req);
      if (!admin) {
        res.status(401).json({ success: false, error: 'Sesión no válida', code: 'UNAUTHENTICATED' });
        return;
      }
      if (admin.mustChangePassword && !allowPendingPasswordChange) {
        res.status(403).json({
          success: false,
          error: 'Debes cambiar la contraseña antes de continuar',
          code: 'PASSWORD_CHANGE_REQUIRED',
        });
        return;
      }
      (req as any).admin = admin;
      next();
    } catch (error) {
      next(error);
    }
  };
}

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => ipKeyGenerator(clientIp(req) || 'unknown'),
  message: { success: false, error: 'Demasiados intentos. Espera 15 minutos.' },
});

const loginSchema = z.object({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(1).max(200),
});

export const authRouter = Router();

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Usuario y contraseña obligatorios' });
      return;
    }
    const { username, password } = parsed.data;
    const admin = await prisma.adminUser.findUnique({ where: { username: username.toLowerCase() } });

    if (admin?.lockedUntil && admin.lockedUntil > new Date()) {
      await verifyPassword(password, DUMMY_HASH); // mismo tiempo de respuesta
      await audit(req, 'login_locked', username, undefined, admin.id);
      const minutes = Math.ceil((admin.lockedUntil.getTime() - Date.now()) / 60000);
      res.status(429).json({ success: false, error: `Cuenta bloqueada temporalmente. Prueba en ${minutes} min.` });
      return;
    }

    const ok = await verifyPassword(password, admin?.passwordHash ?? DUMMY_HASH);
    if (!admin || !ok) {
      if (admin) {
        const failed = admin.failedAttempts + 1;
        await prisma.adminUser.update({
          where: { id: admin.id },
          data: {
            failedAttempts: failed >= MAX_FAILED ? 0 : failed,
            lockedUntil: failed >= MAX_FAILED ? new Date(Date.now() + LOCK_MS) : undefined,
          },
        });
      }
      await audit(req, 'login_failed', username.slice(0, 100), undefined, admin?.id ?? null);
      res.status(401).json({ success: false, error: 'Usuario o contraseña incorrectos' });
      return;
    }

    const token = newSessionToken();
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await prisma.$transaction([
      prisma.adminSession.create({
        data: {
          adminId: admin.id,
          tokenHash: hashToken(token),
          ip: clientIp(req) || null,
          userAgent: (req.get('user-agent') || '').slice(0, 300) || null,
          expiresAt,
        },
      }),
      prisma.adminUser.update({
        where: { id: admin.id },
        data: { failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
      }),
      prisma.adminSession.deleteMany({ where: { expiresAt: { lt: new Date() } } }),
    ]);
    await audit(req, 'login', admin.username, undefined, admin.id);

    res.cookie(ADMIN_COOKIE, token, { ...cookieOptions(), expires: expiresAt });
    res.json({ success: true, username: admin.username, mustChangePassword: admin.mustChangePassword });
  } catch (error) {
    logger.error('Error en login del panel:', error);
    next(error);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const token = req.cookies?.[ADMIN_COOKIE];
    if (typeof token === 'string') {
      await prisma.adminSession.deleteMany({ where: { tokenHash: hashToken(token) } });
    }
    res.clearCookie(ADMIN_COOKIE, cookieOptions());
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

authRouter.get('/me', requireAdmin(true), async (req, res) => {
  const admin = (req as any).admin as AdminContext;
  const row = await prisma.adminUser.findUnique({
    where: { id: admin.id },
    select: { username: true, mustChangePassword: true, lastLoginAt: true, passwordChangedAt: true },
  });
  res.json({ success: true, ...row });
});

const changeSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(1).max(200),
});

authRouter.post('/change-password', requireAdmin(true), async (req, res, next) => {
  try {
    const admin = (req as any).admin as AdminContext;
    const parsed = changeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: 'Datos inválidos' });
      return;
    }
    const { currentPassword, newPassword } = parsed.data;
    const row = await prisma.adminUser.findUnique({ where: { id: admin.id } });
    if (!row || !(await verifyPassword(currentPassword, row.passwordHash))) {
      await audit(req, 'password_change_failed', admin.username);
      res.status(400).json({ success: false, error: 'La contraseña actual no es correcta' });
      return;
    }
    const problem = passwordProblem(newPassword);
    if (problem) {
      res.status(400).json({ success: false, error: problem });
      return;
    }
    if (await verifyPassword(newPassword, row.passwordHash)) {
      res.status(400).json({ success: false, error: 'La nueva contraseña debe ser distinta de la actual' });
      return;
    }
    await prisma.$transaction([
      prisma.adminUser.update({
        where: { id: admin.id },
        data: { passwordHash: await hashPassword(newPassword), mustChangePassword: false, passwordChangedAt: new Date() },
      }),
      // Cierra el resto de sesiones abiertas con la contraseña anterior
      prisma.adminSession.deleteMany({ where: { adminId: admin.id, id: { not: admin.sessionId } } }),
    ]);
    await audit(req, 'password_changed', admin.username);
    res.json({ success: true });
  } catch (error) {
    next(error);
  }
});

authRouter.get('/sessions', requireAdmin(), async (req, res) => {
  const admin = (req as any).admin as AdminContext;
  const sessions = await prisma.adminSession.findMany({
    where: { adminId: admin.id, expiresAt: { gt: new Date() } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, ip: true, userAgent: true, createdAt: true, expiresAt: true },
  });
  res.json({ success: true, currentId: admin.sessionId, sessions });
});

authRouter.post('/logout-others', requireAdmin(), async (req, res) => {
  const admin = (req as any).admin as AdminContext;
  const { count } = await prisma.adminSession.deleteMany({
    where: { adminId: admin.id, id: { not: admin.sessionId } },
  });
  await audit(req, 'logout_others', admin.username, { closed: count });
  res.json({ success: true, closed: count });
});
