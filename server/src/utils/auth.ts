import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, TokenPayload } from './jwt.js';

// Extender Request para incluir el usuario autenticado
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace -- augmentación de tipos de Express
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

/**
 * Middleware que requiere autenticación
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Token de autenticación requerido' });
    return;
  }

  const token = authHeader.substring(7); // Remover "Bearer "

  try {
    const payload = verifyAccessToken(token);
    req.user = payload;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Token inválido o expirado' });
  }
}



/**
 * Usuario del token Bearer si viene uno válido; null si no hay token o no es válido.
 * Para rutas que admiten tanto invitados como usuarios registrados (salas privadas).
 */
export function getOptionalUser(req: Request): TokenPayload | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  try {
    return verifyAccessToken(authHeader.substring(7));
  } catch {
    return null;
  }
}
