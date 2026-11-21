import { Router, type NextFunction, type Request, type Response } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma, getIO, connectedUsers } from '../index.js';
import logger from '../utils/logger.js';
import { audit, clientIp } from './security.js';
import { requireAdmin } from './auth.js';
import { invalidateLinkCache } from '../routes/go.routes.js';
import { sendPasswordResetEmail } from '../utils/password-reset.js';
import { emailConfigured } from '../utils/email.js';

export const dataRouter = Router();
dataRouter.use(requireAdmin());

type Handler = (req: Request, res: Response) => Promise<void>;
/** Envuelve un handler async: errores de Prisma conocidos → mensaje claro. */
const h = (fn: Handler) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    await fn(req, res);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === 'P2002') {
        res.status(409).json({ success: false, error: 'Ya existe un registro con ese valor único' });
        return;
      }
      if (error.code === 'P2003' || error.code === 'P2014') {
        res.status(409).json({
          success: false,
          error: 'No se puede: hay otros registros que dependen de este (partidas, amistades, torneos...)',
        });
        return;
      }
      if (error.code === 'P2025') {
        res.status(404).json({ success: false, error: 'Registro no encontrado' });
        return;
      }
    }
    logger.error('Error en el panel de administración:', error);
    next(error);
  }
};

const TZ = 'America/Panama';
const DAY_MS = 86_400_000;
const dayKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD
const clampDays = (v: unknown, def = 30) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 1 && n <= 365 ? Math.floor(n) : def;
};
const lastDays = (days: number) => {
  const out: string[] = [];
  for (let i = days - 1; i >= 0; i--) out.push(dayKey(new Date(Date.now() - i * DAY_MS)));
  return [...new Set(out)];
};

/** Recuento diario (hora de Panamá). Tabla y columna salen de esta lista fija, nunca del cliente. */
const DAILY_SOURCES = {
  signups: { table: 'users', column: 'createdAt' },
  games: { table: 'game_rooms', column: 'createdAt' },
  matches: { table: 'match_history', column: 'playedAt' },
  clicks: { table: 'referral_clicks', column: 'createdAt' },
  logins: { table: 'users', column: 'lastLoginAt' },
} as const;

async function dailyCounts(
  key: keyof typeof DAILY_SOURCES,
  days: number,
  extraWhere = '',
  params: unknown[] = [],
): Promise<{ day: string; count: number }[]> {
  const { table, column } = DAILY_SOURCES[key];
  const since = new Date(Date.now() - days * DAY_MS);
  const rows = await prisma.$queryRawUnsafe<{ day: string; count: number }[]>(
    `SELECT to_char(("${column}" AT TIME ZONE 'UTC') AT TIME ZONE '${TZ}', 'YYYY-MM-DD') AS day, count(*)::int AS count
     FROM "${table}" WHERE "${column}" >= $1 ${extraWhere} GROUP BY 1`,
    since,
    ...params,
  );
  const map = new Map(rows.map((r) => [r.day, Number(r.count)]));
  return lastDays(days).map((day) => ({ day, count: map.get(day) ?? 0 }));
}

// ---------------------------------------------------------------- Resumen

dataRouter.get(
  '/overview',
  h(async (req, res) => {
    const days = clampDays(req.query.days);
    const since = new Date(Date.now() - days * DAY_MS);
    const d7 = new Date(Date.now() - 7 * DAY_MS);
    const d1 = new Date(Date.now() - DAY_MS);
    // Partidas con un rival automático: no son actividad real, se excluyen de las estadísticas.
    const botIds = (await prisma.user.findMany({ where: { isBot: true }, select: { id: true } })).map((b) => b.id);
    const noBotRoom: Prisma.GameRoomWhereInput = {
      AND: [
        { OR: [{ player1UserId: null }, { player1UserId: { notIn: botIds } }] },
        { OR: [{ player2UserId: null }, { player2UserId: { notIn: botIds } }] },
      ],
    };
    const noBotMatch: Prisma.MatchHistoryWhereInput = {
      player1Id: { notIn: botIds },
      OR: [{ player2Id: null }, { player2Id: { notIn: botIds } }],
    };
    const ids = botIds.length ? botIds : ['-'];
    const noBotRoomSql = 'AND ("player1UserId" IS NULL OR "player1UserId" <> ALL($2)) AND ("player2UserId" IS NULL OR "player2UserId" <> ALL($2))';
    const noBotMatchSql = 'AND "player1Id" <> ALL($2) AND ("player2Id" IS NULL OR "player2Id" <> ALL($2))';

    const [
      users,
      newUsers,
      newUsers7d,
      active7d,
      active1d,
      gamesByStatus,
      matchesRange,
      tournaments,
      clicksTotal,
      clicksRange,
      unread,
      online,
    ] = await Promise.all([
      // Los rivales automáticos del emparejamiento no cuentan como usuarios.
      prisma.user.count({ where: { isBot: false } }),
      prisma.user.count({ where: { isBot: false, createdAt: { gte: since } } }),
      prisma.user.count({ where: { isBot: false, createdAt: { gte: d7 } } }),
      prisma.user.count({ where: { isBot: false, lastLoginAt: { gte: d7 } } }),
      prisma.user.count({ where: { isBot: false, lastLoginAt: { gte: d1 } } }),
      prisma.gameRoom.groupBy({ by: ['status'], where: noBotRoom, _count: { _all: true } }),
      prisma.matchHistory.count({ where: { playedAt: { gte: since }, ...noBotMatch } }),
      prisma.tournament.count(),
      prisma.referralClick.count(),
      prisma.referralClick.count({ where: { createdAt: { gte: since } } }),
      prisma.notification.count({ where: { read: false } }),
      Promise.resolve(connectedUsers.size),
    ]);
    const [bots, botMatchesRange] = await Promise.all([
      prisma.user.count({ where: { isBot: true } }),
      prisma.matchHistory.count({ where: { playedAt: { gte: since }, NOT: noBotMatch } }),
    ]);

    const [signups, games, matches, clicks, bySource, recentUsers, topPlayers, ratingRows] = await Promise.all([
      dailyCounts('signups', days, 'AND "isBot" = false'),
      dailyCounts('games', days, noBotRoomSql, [ids]),
      dailyCounts('matches', days, noBotMatchSql, [ids]),
      dailyCounts('clicks', days),
      prisma.referralClick.groupBy({
        by: ['source'],
        where: { createdAt: { gte: since } },
        _count: { _all: true },
      }),
      prisma.user.findMany({
        where: { isBot: false },
        orderBy: { createdAt: 'desc' },
        take: 6,
        select: { id: true, username: true, email: true, createdAt: true, rating: true },
      }),
      prisma.user.findMany({
        where: { isBot: false },
        orderBy: { rating: 'desc' },
        take: 6,
        select: { id: true, username: true, rating: true, gamesPlayed: true, gamesWon: true },
      }),
      prisma.$queryRaw<{ bucket: number; count: number }[]>`
        SELECT (floor(rating / 100) * 100)::int AS bucket, count(*)::int AS count
        FROM users WHERE "isBot" = false GROUP BY 1 ORDER BY 1`,
    ]);

    const status = Object.fromEntries(gamesByStatus.map((g) => [g.status, g._count._all]));
    res.json({
      success: true,
      days,
      totals: {
        users,
        newUsers,
        newUsers7d,
        active7d,
        active1d,
        online,
        gamesTotal: Object.values(status).reduce((a, b) => a + b, 0),
        gamesPlaying: status.PLAYING ?? 0,
        gamesWaiting: status.WAITING ?? 0,
        gamesFinished: status.FINISHED ?? 0,
        matchesRange,
        tournaments,
        clicksTotal,
        clicksRange,
        unreadNotifications: unread,
        bots,
        botMatchesRange,
      },
      series: { signups, games, matches, clicks },
      clicksBySource: bySource
        .map((r) => ({ source: r.source, clicks: r._count._all }))
        .sort((a, b) => b.clicks - a.clicks),
      ratingBuckets: ratingRows.map((r) => ({ bucket: Number(r.bucket), count: Number(r.count) })),
      recentUsers,
      topPlayers,
    });
  }),
);

// ---------------------------------------------------------------- Usuarios

const USER_SORTS = ['createdAt', 'rating', 'gamesPlayed', 'lastLoginAt', 'username'] as const;
const userSelect = {
  id: true,
  username: true,
  email: true,
  rating: true,
  ratingPeak: true,
  gamesPlayed: true,
  gamesWon: true,
  gamesLost: true,
  allowFriendRequests: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
  isBot: true,
} satisfies Prisma.UserSelect;

const pageOf = (req: Request, defSize = 25) => {
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const pageSize = Math.min(100, Math.max(1, Math.floor(Number(req.query.pageSize) || defSize)));
  return { page, pageSize, skip: (page - 1) * pageSize };
};

dataRouter.get(
  '/users',
  h(async (req, res) => {
    const { page, pageSize, skip } = pageOf(req);
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 100) : '';
    const sort = USER_SORTS.includes(req.query.sort as any) ? (req.query.sort as (typeof USER_SORTS)[number]) : 'createdAt';
    const dir = req.query.dir === 'asc' ? 'asc' : 'desc';
    // kind: humans (por defecto) | bots | all
    const kind = req.query.kind === 'bots' ? { isBot: true } : req.query.kind === 'all' ? {} : { isBot: false };
    const where: Prisma.UserWhereInput = search
      ? {
          ...kind,
          OR: [
            { username: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
            { id: search },
          ],
        }
      : kind;
    const [total, rows] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip,
        take: pageSize,
        orderBy: sort === 'lastLoginAt' ? { lastLoginAt: { sort: dir, nulls: 'last' } } : { [sort]: dir },
        select: userSelect,
      }),
    ]);
    res.json({ success: true, total, page, pageSize, rows });
  }),
);

dataRouter.get(
  '/users/:id',
  h(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: userSelect });
    if (!user) {
      res.status(404).json({ success: false, error: 'Usuario no encontrado' });
      return;
    }
    const [matches, friends, achievements, sessions, notifications] = await Promise.all([
      prisma.matchHistory.findMany({
        where: { OR: [{ player1Id: user.id }, { player2Id: user.id }] },
        orderBy: { playedAt: 'desc' },
        take: 15,
      }),
      prisma.friendship.count({
        where: { status: 'ACCEPTED', OR: [{ requesterId: user.id }, { receiverId: user.id }] },
      }),
      prisma.userAchievement.count({ where: { userId: user.id, unlocked: true } }),
      prisma.session.count({ where: { userId: user.id, expiresAt: { gt: new Date() } } }),
      prisma.notification.count({ where: { userId: user.id } }),
    ]);
    // Nombres de los rivales para el historial
    const rivalIds = [...new Set(matches.flatMap((m) => [m.player1Id, m.player2Id]).filter((x): x is string => !!x && x !== user.id))];
    const rivals = await prisma.user.findMany({ where: { id: { in: rivalIds } }, select: { id: true, username: true } });
    res.json({
      success: true,
      user,
      stats: { friends, achievements, activeSessions: sessions, notifications, online: connectedUsers.has(user.id) },
      matches,
      names: Object.fromEntries(rivals.map((r) => [r.id, r.username])),
    });
  }),
);

const userPatch = z
  .object({
    username: z.string().trim().min(3).max(20).regex(/^[a-zA-Z0-9_]+$/, 'Solo letras, números y _'),
    email: z.string().trim().toLowerCase().email().max(200),
    rating: z.number().int().min(0).max(10000),
    ratingPeak: z.number().int().min(0).max(10000),
    gamesPlayed: z.number().int().min(0),
    gamesWon: z.number().int().min(0),
    gamesLost: z.number().int().min(0),
    allowFriendRequests: z.boolean(),
  })
  .partial()
  .strict();

dataRouter.patch(
  '/users/:id',
  h(async (req, res) => {
    const parsed = userPatch.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Datos inválidos' });
      return;
    }
    const before = await prisma.user.findUnique({ where: { id: req.params.id }, select: userSelect });
    const user = await prisma.user.update({ where: { id: req.params.id }, data: parsed.data, select: userSelect });
    const changes = Object.fromEntries(
      Object.keys(parsed.data).map((k) => [k, { from: (before as any)?.[k], to: (user as any)[k] }]),
    );
    await audit(req, 'user.update', user.username, changes);
    res.json({ success: true, user });
  }),
);

dataRouter.post(
  '/users/:id/logout',
  h(async (req, res) => {
    const { count } = await prisma.session.deleteMany({ where: { userId: req.params.id } });
    await audit(req, 'user.logout', req.params.id, { sessions: count });
    res.json({ success: true, closed: count });
  }),
);

dataRouter.post(
  '/users/:id/send-reset',
  h(async (req, res) => {
    if (!emailConfigured()) {
      res.status(503).json({ success: false, error: 'El envío de correos no está configurado (falta RESEND_API_KEY en Railway)' });
      return;
    }
    const user = await prisma.user.findUnique({
      where: { id: req.params.id },
      select: { id: true, email: true, username: true },
    });
    if (!user) {
      res.status(404).json({ success: false, error: 'Usuario no encontrado' });
      return;
    }
    try {
      const { expiresAt } = await sendPasswordResetEmail(user, 'admin', clientIp(req));
      await audit(req, 'user.password_reset_sent', user.username, { email: user.email, expiresAt });
      res.json({ success: true, email: user.email, expiresAt });
    } catch (error) {
      await audit(req, 'user.password_reset_failed', user.username, { error: (error as Error).message });
      res.status(502).json({ success: false, error: (error as Error).message });
    }
  }),
);

dataRouter.delete(
  '/users/:id',
  h(async (req, res) => {
    const user = await prisma.user.delete({ where: { id: req.params.id }, select: { username: true, email: true } });
    await audit(req, 'user.delete', user.username, user);
    res.json({ success: true });
  }),
);

// ---------------------------------------------------------------- Enlaces /go/:slug

const destinationSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (v) => (v.startsWith('/') && !v.startsWith('//')) || /^https:\/\/[^\s]+$/i.test(v),
    'El destino debe ser una ruta interna (/algo) o una URL https://',
  );
const linkSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9][a-z0-9-_]*$/, 'El identificador solo admite minúsculas, números, - y _'),
  label: z.string().trim().min(1).max(60),
  destination: destinationSchema.default('/'),
  enabled: z.boolean().default(true),
});

dataRouter.get(
  '/links',
  h(async (req, res) => {
    const days = clampDays(req.query.days);
    const since = new Date(Date.now() - days * DAY_MS);
    const d7 = new Date(Date.now() - 7 * DAY_MS);
    const [links, all, range, week, series] = await Promise.all([
      prisma.referralLink.findMany({ orderBy: { slug: 'asc' } }),
      prisma.referralClick.groupBy({ by: ['source'], _count: { _all: true } }),
      prisma.referralClick.groupBy({ by: ['source'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
      prisma.referralClick.groupBy({ by: ['source'], where: { createdAt: { gte: d7 } }, _count: { _all: true } }),
      dailyCounts('clicks', days),
    ]);
    const m = (rows: { source: string; _count: { _all: number } }[]) =>
      new Map(rows.map((r) => [r.source, r._count._all]));
    const [mAll, mRange, mWeek] = [m(all), m(range), m(week)];
    res.json({
      success: true,
      days,
      links: links.map((l) => ({
        ...l,
        clicksTotal: mAll.get(l.slug) ?? 0,
        clicksRange: mRange.get(l.slug) ?? 0,
        clicks7d: mWeek.get(l.slug) ?? 0,
      })),
      series,
    });
  }),
);

dataRouter.get(
  '/links/:id/series',
  h(async (req, res) => {
    const link = await prisma.referralLink.findUnique({ where: { id: req.params.id } });
    if (!link) {
      res.status(404).json({ success: false, error: 'Enlace no encontrado' });
      return;
    }
    const days = clampDays(req.query.days);
    res.json({ success: true, series: await dailyCounts('clicks', days, 'AND "source" = $2', [link.slug]) });
  }),
);

dataRouter.post(
  '/links',
  h(async (req, res) => {
    const parsed = linkSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Datos inválidos' });
      return;
    }
    const link = await prisma.referralLink.create({ data: parsed.data });
    invalidateLinkCache();
    await audit(req, 'link.create', link.slug, parsed.data);
    res.json({ success: true, link });
  }),
);

dataRouter.patch(
  '/links/:id',
  h(async (req, res) => {
    const parsed = linkSchema.partial().strict().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Datos inválidos' });
      return;
    }
    const before = await prisma.referralLink.findUnique({ where: { id: req.params.id } });
    if (!before) {
      res.status(404).json({ success: false, error: 'Enlace no encontrado' });
      return;
    }
    const link = await prisma.$transaction(async (tx) => {
      const updated = await tx.referralLink.update({ where: { id: req.params.id }, data: parsed.data });
      // Si cambia el identificador, los clics anteriores siguen contando para este enlace
      if (parsed.data.slug && parsed.data.slug !== before.slug) {
        await tx.referralClick.updateMany({ where: { source: before.slug }, data: { source: updated.slug } });
      }
      return updated;
    });
    invalidateLinkCache();
    await audit(req, 'link.update', link.slug, parsed.data);
    res.json({ success: true, link });
  }),
);

dataRouter.post(
  '/links/:id/reset',
  h(async (req, res) => {
    const link = await prisma.referralLink.findUnique({ where: { id: req.params.id } });
    if (!link) {
      res.status(404).json({ success: false, error: 'Enlace no encontrado' });
      return;
    }
    const { count } = await prisma.referralClick.deleteMany({ where: { source: link.slug } });
    await audit(req, 'link.reset', link.slug, { deletedClicks: count });
    res.json({ success: true, deleted: count });
  }),
);

dataRouter.delete(
  '/links/:id',
  h(async (req, res) => {
    const link = await prisma.referralLink.delete({ where: { id: req.params.id } });
    let deleted = 0;
    if (req.query.purge === '1') {
      deleted = (await prisma.referralClick.deleteMany({ where: { source: link.slug } })).count;
    }
    invalidateLinkCache();
    await audit(req, 'link.delete', link.slug, { deletedClicks: deleted });
    res.json({ success: true });
  }),
);

// ---------------------------------------------------------------- Notificaciones

const broadcastSchema = z
  .object({
    audience: z.enum(['ALL', 'USERS']),
    userIds: z.array(z.string().min(1).max(64)).max(5000).optional(),
    message: z.string().trim().min(1, 'Escribe el mensaje').max(500),
    link: z
      .string()
      .trim()
      .max(300)
      .refine((v) => v === '' || (v.startsWith('/') && !v.startsWith('//')), 'El enlace debe ser una ruta interna, p. ej. /tournaments')
      .optional(),
  })
  .refine((d) => d.audience === 'ALL' || (d.userIds && d.userIds.length > 0), {
    message: 'Elige al menos un usuario',
  });

dataRouter.get(
  '/broadcasts',
  h(async (req, res) => {
    const { page, pageSize, skip } = pageOf(req, 20);
    const [total, rows] = await Promise.all([
      prisma.adminBroadcast.count(),
      prisma.adminBroadcast.findMany({ orderBy: { createdAt: 'desc' }, skip, take: pageSize }),
    ]);
    const reads = await prisma.notification.groupBy({
      by: ['broadcastId'],
      where: { broadcastId: { in: rows.map((r) => r.id) }, read: true },
      _count: { _all: true },
    });
    const readMap = new Map(reads.map((r) => [r.broadcastId, r._count._all]));
    res.json({
      success: true,
      total,
      page,
      pageSize,
      rows: rows.map((r) => ({ ...r, readCount: readMap.get(r.id) ?? 0 })),
    });
  }),
);

dataRouter.post(
  '/broadcasts',
  h(async (req, res) => {
    const parsed = broadcastSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ success: false, error: parsed.error.issues[0]?.message || 'Datos inválidos' });
      return;
    }
    const { audience, userIds, message } = parsed.data;
    const link = parsed.data.link || null;
    const recipients =
      audience === 'ALL'
        ? (await prisma.user.findMany({ select: { id: true } })).map((u) => u.id)
        : (await prisma.user.findMany({ where: { id: { in: [...new Set(userIds)] } }, select: { id: true } })).map(
            (u) => u.id,
          );
    if (recipients.length === 0) {
      res.status(400).json({ success: false, error: 'No hay destinatarios' });
      return;
    }

    const broadcast = await prisma.adminBroadcast.create({
      data: { message, link, audience, recipientCount: recipients.length },
    });
    for (let i = 0; i < recipients.length; i += 1000) {
      await prisma.notification.createMany({
        data: recipients.slice(i, i + 1000).map((userId) => ({
          userId,
          type: 'announcement',
          message,
          link,
          broadcastId: broadcast.id,
        })),
      });
    }

    // Aviso en tiempo real a los que están conectados
    const io = getIO();
    let delivered = 0;
    for (const userId of recipients) {
      const socketId = connectedUsers.get(userId);
      if (socketId) {
        io.to(socketId).emit('notification:new', { type: 'announcement', message, link });
        delivered++;
      }
    }
    await audit(req, 'broadcast.send', audience, { message, link, recipients: recipients.length, delivered });
    res.json({ success: true, broadcast, delivered });
  }),
);

dataRouter.delete(
  '/broadcasts/:id',
  h(async (req, res) => {
    const [{ count }, broadcast] = await prisma.$transaction([
      prisma.notification.deleteMany({ where: { broadcastId: req.params.id } }),
      prisma.adminBroadcast.delete({ where: { id: req.params.id } }),
    ]);
    await audit(req, 'broadcast.delete', broadcast.message.slice(0, 80), { removedNotifications: count });
    res.json({ success: true, removed: count });
  }),
);

// ---------------------------------------------------------------- Base de datos (genérico)

/** Tablas del panel: no se exponen en el explorador. */
const HIDDEN_MODELS = new Set(['AdminUser', 'AdminSession', 'AdminAuditLog']);
/** Campos que nunca salen del servidor. */
const SECRET_FIELDS: Record<string, string[]> = {
  User: ['passwordHash'],
  Session: ['refreshToken'],
};
const READONLY_FIELDS = new Set(['createdAt']);

type DmmfModel = (typeof Prisma.dmmf.datamodel.models)[number];
type DmmfField = DmmfModel['fields'][number];

const models = () => Prisma.dmmf.datamodel.models.filter((m) => !HIDDEN_MODELS.has(m.name));
const findModel = (name: string) => models().find((m) => m.name === name);
const delegate = (m: DmmfModel) => (prisma as any)[m.name.charAt(0).toLowerCase() + m.name.slice(1)];
const scalarFields = (m: DmmfModel) =>
  m.fields.filter((f) => (f.kind === 'scalar' || f.kind === 'enum') && !(SECRET_FIELDS[m.name] ?? []).includes(f.name));
const idField = (m: DmmfModel) => m.fields.find((f) => f.isId);
const editable = (f: DmmfField) => !f.isId && !f.isUpdatedAt && !READONLY_FIELDS.has(f.name) && !f.isList;

const describe = (m: DmmfModel) => ({
  name: m.name,
  table: m.dbName ?? m.name,
  idField: idField(m)?.name ?? null,
  fields: scalarFields(m).map((f) => ({
    name: f.name,
    type: f.type,
    kind: f.kind,
    isId: f.isId,
    isRequired: f.isRequired,
    isList: f.isList,
    editable: editable(f),
    isUnique: f.isUnique,
  })),
});

function coerce(f: DmmfField, value: unknown): unknown {
  if (value === null || value === '') {
    if (f.isRequired) {
      if (value === '' && f.type === 'String') return '';
      throw new Error(`"${f.name}" es obligatorio`);
    }
    return null;
  }
  switch (f.type) {
    case 'String':
      return String(value);
    case 'Int': {
      const n = Number(value);
      if (!Number.isInteger(n)) throw new Error(`"${f.name}" debe ser un número entero`);
      return n;
    }
    case 'Float':
    case 'Decimal': {
      const n = Number(value);
      if (!Number.isFinite(n)) throw new Error(`"${f.name}" debe ser un número`);
      return n;
    }
    case 'BigInt':
      return BigInt(String(value));
    case 'Boolean':
      if (value === true || value === 'true') return true;
      if (value === false || value === 'false') return false;
      throw new Error(`"${f.name}" debe ser verdadero o falso`);
    case 'DateTime': {
      const d = new Date(String(value));
      if (Number.isNaN(d.getTime())) throw new Error(`"${f.name}" no es una fecha válida`);
      return d;
    }
    case 'Json':
      return typeof value === 'string' ? JSON.parse(value) : value;
    default:
      return value;
  }
}

/** BigInt no se puede serializar a JSON. */
const safeJson = (v: unknown) =>
  JSON.parse(JSON.stringify(v, (_k, val) => (typeof val === 'bigint' ? val.toString() : val)));

dataRouter.get(
  '/db/models',
  h(async (_req, res) => {
    const list = await Promise.all(
      models().map(async (m) => ({ ...describe(m), count: await delegate(m).count() })),
    );
    res.json({ success: true, models: list });
  }),
);

dataRouter.get(
  '/db/:model',
  h(async (req, res) => {
    const m = findModel(req.params.model);
    if (!m) {
      res.status(404).json({ success: false, error: 'Tabla no encontrada' });
      return;
    }
    const { page, pageSize, skip } = pageOf(req);
    const fields = scalarFields(m);
    const search = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 200) : '';
    const strings = fields.filter((f) => f.type === 'String' && !f.isList);
    const where = search
      ? { OR: strings.map((f) => (f.isId ? { [f.name]: search } : { [f.name]: { contains: search, mode: 'insensitive' } })) }
      : {};
    const sortField = fields.find((f) => f.name === req.query.sort && !f.isList);
    const fallback = fields.find((f) => f.name === 'createdAt') ?? idField(m);
    const sort = (sortField ?? fallback)?.name;
    const dir = req.query.dir === 'asc' ? 'asc' : 'desc';
    const select = Object.fromEntries(fields.map((f) => [f.name, true]));
    const [total, rows] = await Promise.all([
      delegate(m).count({ where }),
      delegate(m).findMany({ where, skip, take: pageSize, select, orderBy: sort ? { [sort]: dir } : undefined }),
    ]);
    res.json({ success: true, model: describe(m), total, page, pageSize, rows: safeJson(rows) });
  }),
);

dataRouter.patch(
  '/db/:model/:id',
  h(async (req, res) => {
    const m = findModel(req.params.model);
    const id = m && idField(m);
    if (!m || !id) {
      res.status(404).json({ success: false, error: 'Tabla no encontrada' });
      return;
    }
    const input = (req.body?.data ?? {}) as Record<string, unknown>;
    const data: Record<string, unknown> = {};
    try {
      for (const [key, value] of Object.entries(input)) {
        const f = scalarFields(m).find((x) => x.name === key);
        if (!f || !editable(f)) throw new Error(`El campo "${key}" no se puede editar`);
        data[key] = coerce(f, value);
      }
    } catch (error) {
      res.status(400).json({ success: false, error: (error as Error).message });
      return;
    }
    if (Object.keys(data).length === 0) {
      res.status(400).json({ success: false, error: 'No hay cambios' });
      return;
    }
    const select = Object.fromEntries(scalarFields(m).map((f) => [f.name, true]));
    const row = await delegate(m).update({ where: { [id.name]: coerce(id, req.params.id) }, data, select });
    await audit(req, 'db.update', `${m.name}:${req.params.id}`, safeJson(data));
    if (m.name === 'ReferralLink') invalidateLinkCache();
    res.json({ success: true, row: safeJson(row) });
  }),
);

dataRouter.delete(
  '/db/:model/:id',
  h(async (req, res) => {
    const m = findModel(req.params.model);
    const id = m && idField(m);
    if (!m || !id) {
      res.status(404).json({ success: false, error: 'Tabla no encontrada' });
      return;
    }
    const select = Object.fromEntries(scalarFields(m).map((f) => [f.name, true]));
    const row = await delegate(m).delete({ where: { [id.name]: coerce(id, req.params.id) }, select });
    await audit(req, 'db.delete', `${m.name}:${req.params.id}`, safeJson(row));
    if (m.name === 'ReferralLink') invalidateLinkCache();
    res.json({ success: true });
  }),
);

// ---------------------------------------------------------------- Registro de actividad

dataRouter.get(
  '/audit',
  h(async (req, res) => {
    const { page, pageSize, skip } = pageOf(req, 50);
    const action = typeof req.query.action === 'string' && req.query.action ? req.query.action : undefined;
    const where: Prisma.AdminAuditLogWhereInput = action ? { action: { startsWith: action } } : {};
    const [total, rows] = await Promise.all([
      prisma.adminAuditLog.count({ where }),
      prisma.adminAuditLog.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take: pageSize }),
    ]);
    res.json({ success: true, total, page, pageSize, rows });
  }),
);
