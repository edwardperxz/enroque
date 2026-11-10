import jwt from 'jsonwebtoken';
import { randomUUID } from 'crypto';
import { ACCESS_TOKEN_EXPIRY, REFRESH_TOKEN_EXPIRY, REFRESH_TOKEN_DAYS } from '../config/constants.js';

const JWT_SECRET: string = process.env.JWT_SECRET as string;
if (!JWT_SECRET) {
  throw new Error(
    'JWT_SECRET es requerido. Configúralo en server/.env con un valor criptográficamente seguro (ej: openssl rand -hex 32)'
  );
}

export interface TokenPayload {
  userId: string;
  username: string;
  email: string;
}

/**
 * Genera un access token JWT
 */
export function generateAccessToken(payload: TokenPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: ACCESS_TOKEN_EXPIRY });
}

/**
 * Genera un refresh token JWT
 */
export function generateRefreshToken(payload: { userId: string }): string {
  // jwtid único: dos sesiones creadas en el mismo segundo no deben producir el
  // mismo token (Session.refreshToken es UNIQUE en la BD).
  return jwt.sign({ userId: payload.userId }, JWT_SECRET, { expiresIn: REFRESH_TOKEN_EXPIRY, jwtid: randomUUID() });
}

/**
 * Verifica y decodifica un access token
 */
export function verifyAccessToken(token: string): TokenPayload {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as TokenPayload;
    return decoded;
  } catch (error) {
    throw new Error('Token inválido o expirado', { cause: error });
  }
}

/**
 * Verifica y decodifica un refresh token
 */
export function verifyRefreshToken(token: string): { userId: string } {
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
    return decoded;
  } catch (error) {
    throw new Error('Refresh token inválido o expirado', { cause: error });
  }
}

/**
 * Obtiene la fecha de expiración para el refresh token
 */
export function getRefreshTokenExpiry(): Date {
  const now = new Date();
  now.setDate(now.getDate() + REFRESH_TOKEN_DAYS);
  return now;
}
