import { Request, Response } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { PrismaClient } from '@prisma/client';
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  getRefreshTokenExpiry,
} from '../utils/jwt.js';
import { BCRYPT_ROUNDS, USERNAME_MIN_LENGTH, USERNAME_MAX_LENGTH, PASSWORD_MIN_LENGTH } from '../config/constants.js';
import { HTTP_STATUS, errorResponse } from '../utils/http-status.js';
import logger from '../utils/logger.js';
import { setRefreshTokenCookie, clearRefreshTokenCookie, getRefreshTokenFromCookie } from '../utils/cookies.js';
import { hashResetToken, sendPasswordResetEmail } from '../utils/password-reset.js';
import { dayStreakInfo } from '../utils/day-streak.js';

const prisma = new PrismaClient();

// Esquemas de validación con Zod
const registerSchema = z.object({
  username: z.string().min(USERNAME_MIN_LENGTH, 'El nombre de usuario debe tener al menos 3 caracteres')
    .max(USERNAME_MAX_LENGTH, 'El nombre de usuario no puede exceder 20 caracteres')
    .regex(/^[a-zA-Z0-9_]+$/, 'El nombre de usuario solo puede contener letras, números y guiones bajos'),
  email: z.string().trim().toLowerCase().email('Email inválido'),
  password: z.string().min(PASSWORD_MIN_LENGTH, 'La contraseña debe tener al menos 6 caracteres')
});

// El login acepta email o nombre de usuario. `identifier` es el campo nuevo;
// `email` se mantiene por compatibilidad con clientes antiguos.
const loginSchema = z.object({
  identifier: z.string().trim().min(1).optional(),
  email: z.string().trim().min(1).optional(),
  password: z.string().min(1, 'La contraseña es requerida')
}).refine((d) => d.identifier || d.email, { message: 'Email o nombre de usuario requerido', path: ['identifier'] });

const updateProfileSchema = z.object({
  username: z.string().min(USERNAME_MIN_LENGTH).max(USERNAME_MAX_LENGTH)
    .regex(/^[a-zA-Z0-9_]+$/, 'El nombre de usuario solo puede contener letras, números y guiones bajos')
    .optional(),
  email: z.string().trim().toLowerCase().email('Email inválido').optional()
});

/**
 * POST /api/auth/register
 * Registrar un nuevo usuario
 */
export async function register(req: Request, res: Response): Promise<void> {
  try {
    // Validar datos de entrada
    const validation = registerSchema.safeParse(req.body);
    if (!validation.success) {
      res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Datos inválidos', validation.error.issues));
      return;
    }

    const { username, email, password } = validation.data;

    // Verificar si el email ya está registrado
    const existingEmail = await prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      res.status(HTTP_STATUS.CONFLICT).json(errorResponse('Este email ya está registrado'));
      return;
    }

    // Verificar si el nombre de usuario ya existe
    const existingUsername = await prisma.user.findUnique({ where: { username } });
    if (existingUsername) {
      res.status(409).json({ error: 'Este nombre de usuario ya está en uso' });
      return;
    }

    // Hashear la contraseña
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    // Crear el usuario
    const user = await prisma.user.create({
      data: {
        username,
        email,
        passwordHash
      }
    });

    // Generar tokens
    const tokenPayload = { userId: user.id, username: user.username, email: user.email };
    const accessToken = generateAccessToken(tokenPayload);
    const refreshToken = generateRefreshToken({ userId: user.id });

    // Guardar refresh token en la base de datos
    await prisma.session.create({
      data: {
        userId: user.id,
        refreshToken,
        expiresAt: getRefreshTokenExpiry()
      }
    });

    // Establecer refresh token como cookie httpOnly (seguro contra XSS)
    setRefreshTokenCookie(res, refreshToken);

    // Responder con los datos del usuario y access token (el refresh token va en cookie)
    res.status(HTTP_STATUS.CREATED).json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        rating: user.rating,
        gamesPlayed: user.gamesPlayed,
        gamesWon: user.gamesWon,
        gamesLost: user.gamesLost,
        ratingPeak: user.ratingPeak,
        createdAt: user.createdAt,
        ...dayStreakInfo(user),
      },
      accessToken,
      // refreshToken se envía como cookie httpOnly, no en el body
    });
  } catch (error) {
    logger.error('Error en registro:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * POST /api/auth/login
 * Iniciar sesión
 */
export async function login(req: Request, res: Response): Promise<void> {
  try {
    // Validar datos de entrada
    const validation = loginSchema.safeParse(req.body);
    if (!validation.success) {
      res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Datos inválidos', validation.error.issues));
      return;
    }

    const { password } = validation.data;
    const identifier = (validation.data.identifier ?? validation.data.email)!;

    // Buscar usuario por email o por nombre de usuario. Los nombres de usuario
    // no pueden contener "@", así que no hay ambigüedad. Ambas columnas son
    // citext, por lo que la búsqueda no distingue mayúsculas.
    const user = identifier.includes('@')
      ? await prisma.user.findUnique({ where: { email: identifier.toLowerCase() } })
      : await prisma.user.findUnique({ where: { username: identifier } });
    if (!user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('Usuario/email o contraseña incorrectos'));
      return;
    }

    // Verificar contraseña
    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('Usuario/email o contraseña incorrectos'));
      return;
    }

    // Generar tokens
    const tokenPayload = { userId: user.id, username: user.username, email: user.email };
    const accessToken = generateAccessToken(tokenPayload);
    const refreshToken = generateRefreshToken({ userId: user.id });

    // Último acceso (analíticas del panel de administración)
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    // Guardar refresh token en la base de datos
    await prisma.session.create({
      data: {
        userId: user.id,
        refreshToken,
        expiresAt: getRefreshTokenExpiry()
      }
    });

    // Establecer refresh token como cookie httpOnly (seguro contra XSS)
    setRefreshTokenCookie(res, refreshToken);

    // Responder con los datos del usuario y access token (el refresh token va en cookie)
    res.json({
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        rating: user.rating,
        gamesPlayed: user.gamesPlayed,
        gamesWon: user.gamesWon,
        gamesLost: user.gamesLost,
        ratingPeak: user.ratingPeak,
        createdAt: user.createdAt,
        ...dayStreakInfo(user),
      },
      accessToken,
      // refreshToken se envía como cookie httpOnly, no en el body
    });
  } catch (error) {
    logger.error('Error en login:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * POST /api/auth/refresh
 * Renovar access token usando refresh token (con rotación)
 * Lee el refresh token de las cookies httpOnly
 */
export async function refresh(req: Request, res: Response): Promise<void> {
  try {
    // Leer refresh token de las cookies httpOnly (fallback al body para compatibilidad)
    const refreshToken = getRefreshTokenFromCookie(req) || req.body.refreshToken;

    if (!refreshToken) {
      res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Refresh token requerido'));
      return;
    }

    // Verificar refresh token
    const payload = verifyRefreshToken(refreshToken);

    // Verificar que la sesión existe y no está expirada
    const session = await prisma.session.findUnique({
      where: { refreshToken }
    });

    if (!session || session.expiresAt < new Date()) {
      // Si la sesión existe pero está expirada, eliminarla
      if (session) {
        await prisma.session.delete({ where: { id: session.id } });
      }
      clearRefreshTokenCookie(res);
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('Refresh token inválido o expirado'));
      return;
    }

    // Obtener usuario
    const user = await prisma.user.findUnique({
      where: { id: payload.userId }
    });

    if (!user) {
      // Eliminar sesión huérfana
      await prisma.session.delete({ where: { id: session.id } });
      clearRefreshTokenCookie(res);
      res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Usuario no encontrado'));
      return;
    }

    // Rotación de refresh tokens: invalidar el anterior y generar uno nuevo
    const newRefreshToken = generateRefreshToken({ userId: user.id });
    const newRefreshTokenExpiry = getRefreshTokenExpiry();

    // Eliminar sesión anterior y crear nueva con el refresh token rotado
    await prisma.$transaction(async (tx) => {
      await tx.session.delete({ where: { id: session.id } });
      await tx.session.create({
        data: {
          userId: user.id,
          refreshToken: newRefreshToken,
          expiresAt: newRefreshTokenExpiry
        }
      });
    });

    // Último acceso: el refresh se hace en cada visita, así cuenta a quien sigue con la sesión abierta
    await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    // Establecer nuevo refresh token como cookie httpOnly
    setRefreshTokenCookie(res, newRefreshToken);

    // Generar nuevo access token
    const tokenPayload = { userId: user.id, username: user.username, email: user.email };
    const newAccessToken = generateAccessToken(tokenPayload);

    // Devolver access token (el refresh token rotado va en cookie)
    res.json({
      accessToken: newAccessToken,
    });
  } catch (error) {
    logger.error('Error en refresh:', error);
    clearRefreshTokenCookie(res);
    res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('Refresh token inválido'));
  }
}

/**
 * POST /api/auth/logout
 * Cerrar sesión (invalidar refresh token)
 */
export async function logout(req: Request, res: Response): Promise<void> {
  try {
    // Leer refresh token de las cookies httpOnly (fallback al body para compatibilidad)
    const refreshToken = getRefreshTokenFromCookie(req) || req.body.refreshToken;

    if (refreshToken) {
      // Eliminar la sesión de la base de datos
      await prisma.session.deleteMany({
        where: { refreshToken }
      });
    }

    // Limpiar la cookie del refresh token
    clearRefreshTokenCookie(res);

    res.json({ message: 'Sesión cerrada exitosamente' });
  } catch (error) {
    logger.error('Error en logout:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * GET /api/auth/me
 * Obtener el usuario actual autenticado
 */
export async function me(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: req.user.userId },
      select: {
        id: true,
        username: true,
        email: true,
        rating: true,
        gamesPlayed: true,
        gamesWon: true,
        gamesLost: true,
        ratingPeak: true,
        createdAt: true,
        dayStreak: true,
        bestDayStreak: true,
        lastPlayedDay: true,
      }
    });

    if (!user) {
      res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Usuario no encontrado'));
      return;
    }

    const { dayStreak: _ds, bestDayStreak: _bds, lastPlayedDay: _lpd, ...publicUser } = user;
    res.json({ user: { ...publicUser, ...dayStreakInfo(user) } });
  } catch (error) {
    logger.error('Error en me:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * PUT /api/auth/profile
 * Actualizar perfil del usuario
 */
export async function updateProfile(req: Request, res: Response): Promise<void> {
  try {
    if (!req.user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('No autenticado'));
      return;
    }

    // Validar datos de entrada
    const validation = updateProfileSchema.safeParse(req.body);
    if (!validation.success) {
      res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Datos inválidos', validation.error.issues));
      return;
    }

    const data = validation.data;

    // Verificar que el nuevo email no esté en uso
    if (data.email) {
      const existingEmail = await prisma.user.findUnique({ where: { email: data.email } });
      if (existingEmail && existingEmail.id !== req.user.userId) {
        res.status(HTTP_STATUS.CONFLICT).json(errorResponse('Este email ya está en uso'));
        return;
      }
    }

    // Verificar que el nuevo username no esté en uso
    if (data.username) {
      const existingUsername = await prisma.user.findUnique({ where: { username: data.username } });
      if (existingUsername && existingUsername.id !== req.user.userId) {
        res.status(HTTP_STATUS.CONFLICT).json(errorResponse('Este nombre de usuario ya está en uso'));
        return;
      }
    }

    // Actualizar usuario
    const user = await prisma.user.update({
      where: { id: req.user.userId },
      data,
      select: {
        id: true,
        username: true,
        email: true,
        rating: true,
        gamesPlayed: true,
        gamesWon: true,
        gamesLost: true,
        ratingPeak: true,
        createdAt: true,
        updatedAt: true
      }
    });

    res.json({ user });
  } catch (error) {
    logger.error('Error en updateProfile:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

// ---------------------------------------------------------------- Recuperar contraseña

const forgotSchema = z.object({ email: z.string().trim().email('Email inválido').max(200) });
const resetSchema = z.object({
  token: z.string().min(20).max(200),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH, 'La contraseña debe tener al menos 6 caracteres')
    .max(200, 'La contraseña es demasiado larga'),
});
const RESET_COOLDOWN_MS = 60_000; // como mucho un correo por minuto a la misma cuenta

/**
 * POST /api/auth/forgot-password
 * Envía un enlace para restablecer la contraseña. Responde siempre igual, exista o no la
 * cuenta, para no revelar qué emails están registrados.
 */
export async function forgotPassword(req: Request, res: Response): Promise<void> {
  const parsed = forgotSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('Email inválido'));
    return;
  }
  res.json({ success: true, message: 'Si el email está registrado, te hemos enviado un enlace.' });

  // El envío va después de responder: el tiempo de respuesta no delata si la cuenta existe.
  const ip = (req.get('cf-connecting-ip') || req.ip || '').slice(0, 64);
  try {
    const user = await prisma.user.findFirst({
      where: { email: { equals: parsed.data.email, mode: 'insensitive' } },
      select: { id: true, email: true, username: true },
    });
    if (!user) return;
    const recent = await prisma.passwordResetToken.findFirst({
      where: { userId: user.id, createdAt: { gt: new Date(Date.now() - RESET_COOLDOWN_MS) } },
    });
    if (recent) return;
    await sendPasswordResetEmail(user, 'user', ip);
  } catch (error) {
    logger.error('Error enviando el correo de recuperación:', error);
  }
}

/** Busca un enlace vigente (sin usar y sin caducar). */
async function findValidReset(token: string) {
  const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash: hashResetToken(token) } });
  if (!row || row.usedAt || row.expiresAt < new Date()) return null;
  return row;
}

/** GET /api/auth/reset-password/check?token=... — ¿sigue valiendo el enlace? */
export async function checkResetToken(req: Request, res: Response): Promise<void> {
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  const valid = token.length >= 20 && token.length <= 200 && !!(await findValidReset(token));
  res.json({ valid });
}

/**
 * POST /api/auth/reset-password
 * Cambia la contraseña con el token del enlace y cierra todas las sesiones del usuario.
 */
export async function resetPassword(req: Request, res: Response): Promise<void> {
  try {
    const parsed = resetSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse(parsed.error.issues[0]?.message || 'Datos inválidos'));
      return;
    }
    const row = await findValidReset(parsed.data.token);
    if (!row) {
      res.status(HTTP_STATUS.BAD_REQUEST).json(errorResponse('El enlace no es válido o ha caducado. Pide uno nuevo.'));
      return;
    }
    const passwordHash = await bcrypt.hash(parsed.data.password, BCRYPT_ROUNDS);
    await prisma.$transaction([
      prisma.user.update({ where: { id: row.userId }, data: { passwordHash } }),
      prisma.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
      prisma.passwordResetToken.deleteMany({ where: { userId: row.userId, id: { not: row.id } } }),
      prisma.session.deleteMany({ where: { userId: row.userId } }),
    ]);
    res.json({ success: true });
  } catch (error) {
    logger.error('Error restableciendo la contraseña:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}

/**
 * GET /api/auth/username-available?username=...
 * Para el registro: dice si el nombre tiene formato válido y está libre
 * (sin distinguir mayúsculas: la columna es citext).
 */
export async function usernameAvailable(req: Request, res: Response): Promise<void> {
  const username = typeof req.query.username === 'string' ? req.query.username.trim() : '';
  const valid =
    username.length >= USERNAME_MIN_LENGTH &&
    username.length <= USERNAME_MAX_LENGTH &&
    /^[a-zA-Z0-9_]+$/.test(username);
  if (!valid) {
    res.json({ valid: false, available: false });
    return;
  }
  try {
    const existing = await prisma.user.findUnique({ where: { username }, select: { id: true } });
    res.json({ valid: true, available: !existing });
  } catch (error) {
    logger.error('Error comprobando el nombre de usuario:', error);
    res.status(HTTP_STATUS.INTERNAL_ERROR).json(errorResponse('Error interno del servidor'));
  }
}
