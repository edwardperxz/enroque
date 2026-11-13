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

const prisma = new PrismaClient();

// Esquemas de validación con Zod
const registerSchema = z.object({
  username: z.string().min(USERNAME_MIN_LENGTH, 'El nombre de usuario debe tener al menos 3 caracteres')
    .max(USERNAME_MAX_LENGTH, 'El nombre de usuario no puede exceder 20 caracteres')
    .regex(/^[a-zA-Z0-9_]+$/, 'El nombre de usuario solo puede contener letras, números y guiones bajos'),
  email: z.string().email('Email inválido'),
  password: z.string().min(PASSWORD_MIN_LENGTH, 'La contraseña debe tener al menos 6 caracteres')
});

const loginSchema = z.object({
  email: z.string().email('Email inválido'),
  password: z.string().min(1, 'La contraseña es requerida')
});

const updateProfileSchema = z.object({
  username: z.string().min(USERNAME_MIN_LENGTH).max(USERNAME_MAX_LENGTH)
    .regex(/^[a-zA-Z0-9_]+$/, 'El nombre de usuario solo puede contener letras, números y guiones bajos')
    .optional(),
  email: z.string().email('Email inválido').optional()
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
        createdAt: user.createdAt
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

    const { email, password } = validation.data;

    // Buscar usuario por email
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('Email o contraseña incorrectos'));
      return;
    }

    // Verificar contraseña
    const validPassword = await bcrypt.compare(password, user.passwordHash);
    if (!validPassword) {
      res.status(HTTP_STATUS.UNAUTHORIZED).json(errorResponse('Email o contraseña incorrectos'));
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
        createdAt: user.createdAt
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
        createdAt: true
      }
    });

    if (!user) {
      res.status(HTTP_STATUS.NOT_FOUND).json(errorResponse('Usuario no encontrado'));
      return;
    }

    res.json({ user });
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
