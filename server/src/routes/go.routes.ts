import { Router, type Request, type Response } from 'express';
import { timingSafeEqual } from 'crypto';
import { prisma } from '../index.js';
import logger from '../utils/logger.js';

/**
 * Enlaces de redes sociales: /go/instagram, /go/tiktok...
 * Cada visita suma un clic a esa red y redirige a la portada con parámetros UTM.
 * Solo se cuentan las redes de la lista; cualquier otra redirige sin contar
 * (así nadie llena la tabla con nombres inventados).
 */
const SOURCES = new Set([
  'instagram',
  'tiktok',
  'x',
  'twitter',
  'facebook',
  'youtube',
  'twitch',
  'discord',
  'reddit',
  'threads',
  'bluesky',
  'linkedin',
  'whatsapp',
  'telegram',
]);

// Las redes descargan el enlace para generar la vista previa: eso no es una persona.
const BOT_UA =
  /bot|crawl|spider|preview|facebookexternalhit|facebot|whatsapp|telegrambot|slackbot|discordbot|twitterbot|linkedinbot|embedly|skypeuripreview|bingpreview|headless|curl|wget|python-requests/i;

export const goRouter = Router();

goRouter.get('/go/:source', (req: Request, res: Response) => {
  const source = String(req.params.source || '').toLowerCase();
  const known = SOURCES.has(source);
  const isPrefetch = req.get('purpose') === 'prefetch' || req.get('sec-purpose')?.includes('prefetch');

  if (known && !isPrefetch && !BOT_UA.test(req.get('user-agent') || '')) {
    // No se espera a la BD: la redirección sale al instante.
    prisma.referralClick.create({ data: { source } }).catch((error) => {
      logger.error('Error al registrar clic de red social:', error);
    });
  }

  // Que ni Cloudflare ni el navegador cacheen la redirección: cada clic debe llegar aquí.
  res.setHeader('Cache-Control', 'no-store');
  const target = known ? `/?utm_source=${source}&utm_medium=social` : '/';
  res.redirect(302, target);
});

/** Comprueba el token de STATS_TOKEN (cabecera Authorization: Bearer ... o ?token=...). */
const hasStatsToken = (req: Request): boolean => {
  const expected = process.env.STATS_TOKEN;
  if (!expected) return false;
  const header = req.get('authorization')?.replace(/^Bearer\s+/i, '');
  const given = header || (typeof req.query.token === 'string' ? req.query.token : '');
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
};

/**
 * Recuento por red: /api/stats/referrals?token=...&days=30
 * Sin `days` devuelve el total histórico.
 */
goRouter.get('/api/stats/referrals', async (req: Request, res: Response) => {
  if (!hasStatsToken(req)) {
    res.status(404).json({ success: false, error: 'Ruta no encontrada' });
    return;
  }
  const days = Number(req.query.days);
  const since = Number.isFinite(days) && days > 0 ? new Date(Date.now() - days * 86_400_000) : undefined;

  try {
    const rows = await prisma.referralClick.groupBy({
      by: ['source'],
      where: since ? { createdAt: { gte: since } } : undefined,
      _count: { _all: true },
    });
    const bySource = rows
      .map((r) => ({ source: r.source, clicks: r._count._all }))
      .sort((a, b) => b.clicks - a.clicks);
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      success: true,
      since: since?.toISOString() ?? null,
      total: bySource.reduce((n, r) => n + r.clicks, 0),
      bySource,
    });
  } catch (error) {
    logger.error('Error al leer estadísticas de redes:', error);
    res.status(500).json({ success: false, error: 'Error al leer estadísticas' });
  }
});
