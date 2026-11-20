/**
 * Cuentas de los rivales automáticos.
 *
 * Se crean la primera vez que hacen falta con un nombre de BOT_USERNAMES y un
 * perfil creíble (antigüedad, partidas jugadas, victorias). Antes de cada partida
 * se ajusta su rating al del jugador, como si el emparejamiento lo hubiera elegido
 * por nivel. No pueden iniciar sesión (contraseña aleatoria, login bloqueado) ni
 * reciben solicitudes de amistad, y no salen en el ranking.
 */

import crypto from 'crypto';
import bcrypt from 'bcrypt';
import { prisma } from '../index.js';
import { BOT_USERNAMES } from './names.js';
import { isNemesisName, NEMESIS_USERNAMES } from './nemesis.js';

export interface BotAccount {
  id: string;
  username: string;
  rating: number;
  /** Rival «némesis» de unranked (ver nemesis.ts). */
  nemesis: boolean;
}

const randInt = (min: number, max: number) => min + Math.floor(Math.random() * (max - min + 1));

const shuffled = <T>(list: readonly T[]): T[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** Rating parecido al del jugador (nunca idéntico). */
const ratingNear = (target: number) => Math.max(100, target + randInt(-45, 45));

/** Historial inventado para que el perfil de una cuenta nueva no parezca recién creado. */
function believableStats(rating: number) {
  const gamesPlayed = randInt(18, 240);
  const winShare = 0.4 + Math.random() * 0.18;
  const gamesWon = Math.round(gamesPlayed * winShare);
  const gamesLost = Math.max(0, gamesPlayed - gamesWon - randInt(0, Math.round(gamesPlayed * 0.05)));
  const daysAgo = randInt(12, 320);
  return {
    gamesPlayed,
    gamesWon,
    gamesLost,
    unrankedPlayed: randInt(5, 40),
    ratingPeak: rating + randInt(10, 120),
    createdAt: new Date(Date.now() - daysAgo * 86_400_000 - randInt(0, 86_400_000)),
    lastLoginAt: new Date(Date.now() - randInt(0, 3) * 86_400_000),
  };
}

/**
 * Un rival libre (sin otra partida en curso) con rating cercano a `targetRating`.
 * `busy`: bots que ya están jugando según el conductor de partidas.
 * `nemesis`: solo entre las cuentas némesis (si están todas ocupadas, lanza error);
 * sin él, nunca se elige una némesis.
 */
export async function pickBot(targetRating: number, busy: Set<string>, nemesis = false): Promise<BotAccount> {
  const rating = ratingNear(targetRating);

  const existing = await prisma.user.findMany({
    where: { username: { in: [...BOT_USERNAMES] } },
    select: { id: true, username: true, isBot: true, ratingPeak: true },
  });
  const byName = new Map(existing.map((u) => [u.username.toLowerCase(), u]));

  // Bots con partida en curso (también los de antes de un reinicio).
  const playing = await prisma.gameRoom.findMany({
    where: {
      status: 'PLAYING',
      OR: [{ player1User: { isBot: true } }, { player2User: { isBot: true } }],
    },
    select: { player1UserId: true, player2UserId: true },
  });
  const inGame = new Set<string>(busy);
  for (const r of playing) {
    if (r.player1UserId) inGame.add(r.player1UserId);
    if (r.player2UserId) inGame.add(r.player2UserId);
  }

  const names = nemesis ? NEMESIS_USERNAMES : BOT_USERNAMES.filter((n) => !isNemesisName(n));
  for (const name of shuffled(names)) {
    const user = byName.get(name.toLowerCase());
    if (user) {
      // Un jugador real se registró con ese nombre: no se toca.
      if (!user.isBot || inGame.has(user.id)) continue;
      const updated = await prisma.user.update({
        where: { id: user.id },
        data: { rating, ratingPeak: Math.max(user.ratingPeak, rating), lastLoginAt: new Date() },
        select: { id: true, username: true, rating: true },
      });
      return { ...updated, nemesis };
    }

    try {
      const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10);
      const created = await prisma.user.create({
        data: {
          username: name,
          email: `${crypto.randomBytes(10).toString('hex')}@accounts.enroque.invalid`,
          passwordHash,
          rating,
          isBot: true,
          allowFriendRequests: false,
          ...believableStats(rating),
        },
        select: { id: true, username: true, rating: true },
      });
      return { ...created, nemesis };
    } catch {
      // Alguien se registró con ese nombre justo ahora: se prueba con otro.
      continue;
    }
  }

  throw new Error('No quedan rivales automáticos libres');
}
