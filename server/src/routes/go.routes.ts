import { Router, type Request, type Response } from 'express';
import { timingSafeEqual } from 'crypto';
import { prisma } from '../index.js';
import logger from '../utils/logger.js';

/**
 * Enlaces de redes sociales: /go/instagram, /go/tiktok...
 * Los enlaces se gestionan desde el panel (tabla referral_links). Cada visita a un
 * enlace activo suma un clic y redirige a su destino; uno desconocido o desactivado
 * redirige a la portada sin contar (así nadie llena la tabla con nombres inventados).
 */
type CachedLink = { slug: string; destination: string; enabled: boolean };
let linkCache: { at: number; links: Map<string, CachedLink> } | null = null;
const LINK_CACHE_MS = 30_000;

export function invalidateLinkCache(): void {
  linkCache = null;
}

async function getLink(slug: string): Promise<CachedLink | undefined> {
  if (!linkCache || Date.now() - linkCache.at > LINK_CACHE_MS) {
    const rows = await prisma.referralLink.findMany({ select: { slug: true, destination: true, enabled: true } });
    linkCache = { at: Date.now(), links: new Map(rows.map((r) => [r.slug, r])) };
  }
  return linkCache.links.get(slug);
}

/** Añade utm_source/utm_medium al destino (si no los trae ya). */
function withUtm(destination: string, slug: string): string {
  const base = destination.startsWith('/') ? 'https://local.invalid' : undefined;
  try {
    const url = new URL(destination, base);
    if (!url.searchParams.has('utm_source')) url.searchParams.set('utm_source', slug);
    if (!url.searchParams.has('utm_medium')) url.searchParams.set('utm_medium', 'social');
    return base ? `${url.pathname}${url.search}${url.hash}` : url.toString();
  } catch {
    return '/';
  }
}

// Las redes descargan el enlace para generar la vista previa: eso no es una persona.
const BOT_UA =
  /bot|crawl|spider|preview|facebookexternalhit|facebot|whatsapp|telegrambot|slackbot|discordbot|twitterbot|linkedinbot|embedly|skypeuripreview|bingpreview|headless|curl|wget|python-requests/i;

export const goRouter = Router();

goRouter.get('/go/:source', async (req: Request, res: Response) => {
  const source = String(req.params.source || '').toLowerCase().slice(0, 40);
  // Que ni Cloudflare ni el navegador cacheen la redirección: cada clic debe llegar aquí.
  res.setHeader('Cache-Control', 'no-store');

  let link: CachedLink | undefined;
  try {
    link = await getLink(source);
  } catch (error) {
    logger.error('Error al leer enlaces de redes sociales:', error);
  }
  if (!link || !link.enabled) {
    res.redirect(302, '/');
    return;
  }

  const isPrefetch = req.get('purpose') === 'prefetch' || req.get('sec-purpose')?.includes('prefetch');
  if (!isPrefetch && !BOT_UA.test(req.get('user-agent') || '')) {
    // No se espera a la BD: la redirección sale al instante.
    prisma.referralClick.create({ data: { source } }).catch((error) => {
      logger.error('Error al registrar clic de red social:', error);
    });
  }
  res.redirect(302, withUtm(link.destination, source));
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
