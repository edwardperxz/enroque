import express, { type NextFunction, type Request, type Response } from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import path from 'path';
import { timingSafeEqual } from 'crypto';
import logger from '../utils/logger.js';
import { authRouter } from './auth.js';
import { dataRouter } from './routes.js';
import { clientIp } from './security.js';

const isProd = process.env.NODE_ENV === 'production';
/** Subdominio del panel, p. ej. "abc123.enroque.lat". */
const ADMIN_HOST = (process.env.ADMIN_HOST || '').trim().toLowerCase();
/**
 * Clave que añade el Worker de Cloudflare del subdominio al reenviar las peticiones
 * (Railway no permite más dominios propios en el plan actual). Sin ella, el panel no existe.
 */
const GATE_SECRET = process.env.ADMIN_GATE_SECRET || '';

const gateOk = (value: string | undefined): boolean => {
  if (!GATE_SECRET || GATE_SECRET.length < 32 || !value) return false;
  const a = Buffer.from(value);
  const b = Buffer.from(GATE_SECRET);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * ¿La petición va al panel? Llega por el Worker con la clave correcta, o directamente al
 * subdominio si algún día se añade como dominio en Railway. En desarrollo, /admin-api en localhost.
 */
export function isAdminRequest(req: Request): boolean {
  if (gateOk(req.get('x-admin-gate'))) {
    // IP real del visitante: la manda el Worker (el cliente no puede falsearla, el Worker la sobrescribe)
    (req as any).adminClientIp = (req.get('x-admin-client-ip') || '').slice(0, 64);
    return true;
  }
  // Cabecera Host real (no X-Forwarded-Host, que cualquiera puede inventarse)
  const host = (req.get('host') || '').split(':')[0].toLowerCase();
  if (ADMIN_HOST && host === ADMIN_HOST) return true;
  if (!isProd && (host === 'admin.localhost' || req.path.startsWith('/admin-api'))) return true;
  return false;
}

export function createAdminApp(distPath: string) {
  const app = express();
  app.disable('x-powered-by');
  if (isProd) app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          // Cloudflare Web Analytics: Cloudflare inyecta su script en el HTML
          scriptSrc: ["'self'", 'https://static.cloudflareinsights.com'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'", 'https://cloudflareinsights.com'],
          objectSrc: ["'none'"],
          baseUri: ["'none'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      referrerPolicy: { policy: 'no-referrer' },
      crossOriginEmbedderPolicy: false,
      hsts: { maxAge: 31536000, includeSubDomains: true },
    }),
  );
  // Que ningún buscador indexe el panel
  app.use((_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
  });

  app.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 1500,
      standardHeaders: true,
      legacyHeaders: false,
      keyGenerator: (req) => ipKeyGenerator(clientIp(req) || 'unknown'),
    }),
  );

  // ---------- API ----------
  const api = express.Router();
  api.use(express.json({ limit: '200kb' }));
  api.use(cookieParser());
  api.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method === 'GET' || req.method === 'HEAD') return next();
    // Protección CSRF: cabecera propia (un formulario de otra web no puede ponerla)
    // y, si el navegador manda Origin, tiene que ser este mismo subdominio.
    const origin = req.get('origin');
    let sameOrigin = true;
    if (origin) {
      try {
        sameOrigin = new URL(origin).host === (ADMIN_HOST || req.get('host'));
      } catch {
        sameOrigin = false;
      }
    }
    if (req.get('x-admin-request') !== '1' || (isProd && !sameOrigin)) {
      res.status(403).json({ success: false, error: 'Petición no permitida' });
      return;
    }
    next();
  });
  api.use('/auth', authRouter);
  api.use('/', dataRouter);
  api.use((_req, res) => {
    res.status(404).json({ success: false, error: 'Ruta no encontrada' });
  });
  app.use('/admin-api', api);

  // ---------- Página del panel (build de Vite: dist/admin/index.html) ----------
  if (isProd) {
    const adminIndex = path.join(distPath, 'admin', 'index.html');
    app.use('/assets', express.static(path.join(distPath, 'assets'), { immutable: true, maxAge: '1y' }));
    app.get(['/favicon.svg', '/favicon-128.png', '/apple-touch-icon.png', '/wordmark-cream.svg'], (req, res) => {
      res.sendFile(path.join(distPath, req.path));
    });
    // Los navegadores piden /favicon.ico por su cuenta: se sirve el PNG
    app.get('/favicon.ico', (_req, res) => {
      res.type('image/png').sendFile(path.join(distPath, 'favicon-128.png'));
    });
    app.get('*', (req, res) => {
      if (path.extname(req.path)) {
        res.status(404).end();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(adminIndex);
    });
  }

  app.use((err: any, _req: Request, res: Response, _next: NextFunction) => {
    logger.error('Error en el panel:', err);
    res.status(err?.status || 500).json({ success: false, error: 'Error interno del servidor' });
  });

  return app;
}
