import { Response } from 'express';
import { REFRESH_TOKEN_DAYS } from '../config/constants.js';

/**
 * Opciones para cookies httpOnly seguras
 */
const cookieOptions = {
  httpOnly: true, // No accesible desde JavaScript (protección XSS)
  secure: process.env.NODE_ENV === 'production', // Solo HTTPS en producción
  sameSite: 'strict' as const, // Protección CSRF
  path: '/', // Cookie disponible en todas las rutas
  maxAge: REFRESH_TOKEN_DAYS * 24 * 60 * 60 * 1000, // Expiración en milisegundos
};

/**
 * Establece el refresh token como cookie httpOnly
 */
export function setRefreshTokenCookie(res: Response, refreshToken: string): void {
  res.cookie('refreshToken', refreshToken, cookieOptions);
}

/**
 * Limpia la cookie del refresh token
 */
export function clearRefreshTokenCookie(res: Response): void {
  res.clearCookie('refreshToken', {
    ...cookieOptions,
    maxAge: 0, // Expiración inmediata
  });
}

/**
 * Obtiene el refresh token de las cookies
 */
export function getRefreshTokenFromCookie(req: any): string | undefined {
  return req.cookies?.refreshToken;
}
