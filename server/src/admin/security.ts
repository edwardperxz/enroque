import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'crypto';
import type { Request } from 'express';
import { prisma } from '../index.js';
import logger from '../utils/logger.js';

const scrypt = (password: string, salt: Buffer, keylen: number, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) => {
    scryptCb(password, salt, keylen, options, (err, key) => (err ? reject(err) : resolve(key)));
  });

const SCRYPT = { N: 32768, r: 8, p: 1 };
const MAXMEM = 128 * 1024 * 1024;

/** Hash de contraseña con scrypt (nativo de Node): scrypt$N$r$p$sal$hash */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 64, { ...SCRYPT, maxmem: MAXMEM });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, 'base64');
  try {
    const key = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: MAXMEM,
    });
    return key.length === expected.length && timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

/** Hash de contraseña falso para igualar el tiempo de respuesta cuando el usuario no existe. */
export const DUMMY_HASH =
  'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

export const newSessionToken = () => randomBytes(32).toString('base64url');
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** IP real: la que reenvía el Worker del panel; si no, CF-Connecting-IP; si no, la que ve Express. */
export const clientIp = (req: Request): string =>
  ((req as any).adminClientIp || req.get('cf-connecting-ip') || req.ip || '').slice(0, 64);

/** Política mínima: 12+ caracteres, letras y números o símbolos, sin espacios al borde. */
export function passwordProblem(password: string): string | null {
  if (password.length < 12) return 'La contraseña debe tener al menos 12 caracteres';
  if (password.length > 200) return 'La contraseña es demasiado larga';
  if (password.trim() !== password) return 'La contraseña no puede empezar ni terminar con espacios';
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(password)).length;
  if (classes < 3) return 'Combina al menos tres de: minúsculas, mayúsculas, números y símbolos';
  return null;
}

/** Registro de acciones del panel. Nunca rompe la petición si falla. */
export async function audit(
  req: Request,
  action: string,
  target?: string | null,
  details?: unknown,
  adminId?: string | null,
): Promise<void> {
  try {
    await prisma.adminAuditLog.create({
      data: {
        adminId: adminId ?? (req as any).admin?.id ?? null,
        action,
        target: target ?? null,
        details: details === undefined ? null : JSON.stringify(details).slice(0, 4000),
        ip: clientIp(req) || null,
      },
    });
  } catch (error) {
    logger.error('Error guardando registro del panel:', error);
  }
}
