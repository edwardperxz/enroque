/**
 * Mazo secreto de las partidas online.
 *
 * El orden real de las cartas vive solo en el servidor (tabla game_deck_secrets).
 * Lo que se guarda en la sala y se envía a los navegadores lleva las cartas que
 * quedan ordenadas de forma fija (maskDeck): el contador y la composición son los
 * mismos de siempre, pero no se puede saber cuál sale después.
 *
 * Robar una carta lo resuelve el servidor (drawCard). El navegador recibe la carta,
 * la pone encima de su mazo local y aplica el efecto con el mismo código de antes,
 * así que en pantalla no cambia nada. Al jugarla, processCard comprueba que es la
 * misma que salió (`pending`).
 */

import { prisma } from '../index.js';
import { GameManager } from '../bot/engine.js';
import type { GameCard } from '../bot/engine.js';

export interface PendingDraw {
  card: GameCard;
  color: string;
  /** Turno en el que se robó (turnStartedAt): si el turno pasa sin jugarla, caduca. */
  turnKey: string;
}

export interface DeckSecret {
  /** Cartas por robar; la de arriba es la última. */
  cards: GameCard[];
  pending: PendingDraw | null;
}

const parse = (raw: unknown): any => {
  if (typeof raw !== 'string') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

const isCard = (c: any): c is GameCard => !!c && typeof c === 'object' && typeof c.type === 'string';

/** Orden fijo y sin información (por identificador): lo que ven los navegadores. */
export const sortCards = (cards: GameCard[]): GameCard[] =>
  [...cards].filter(isCard).sort((a, b) => String(a.id).localeCompare(String(b.id)));

export function shuffleCards<T>(cards: T[]): T[] {
  const out = [...cards];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Quita el orden del mazo de un estado enviado por un jugador o por el bot (tanto
 * del boardState { deck: { cards } } como del cardState { deck: [...] }).
 */
export function maskDeck(raw: unknown): unknown {
  if (typeof raw !== 'string') return raw;
  const obj = parse(raw);
  if (!obj || typeof obj !== 'object') return raw;
  let changed = false;
  if (Array.isArray(obj.deck)) {
    obj.deck = sortCards(obj.deck);
    changed = true;
  } else if (obj.deck && Array.isArray(obj.deck.cards)) {
    obj.deck.cards = sortCards(obj.deck.cards);
    changed = true;
  }
  return changed ? JSON.stringify(obj) : raw;
}

/** Pila de descartes pública del estado guardado de la sala. */
export function publicDiscard(boardState: string): GameCard[] {
  const pile = parse(boardState)?.deck?.discardPile;
  return Array.isArray(pile) ? pile.filter(isCard) : [];
}

/**
 * Mazo secreto de la sala. Si aún no existe (primera carta de la partida, o una
 * partida de antes de este cambio) se crea: barajando las cartas que quedan según
 * el estado guardado, o un mazo nuevo si todavía no se robó ninguna.
 */
export async function readSecret(roomId: string, boardState: string): Promise<DeckSecret> {
  const row = await prisma.gameDeckSecret.findUnique({ where: { roomId } });
  if (row) {
    const cards = parse(row.cards);
    return { cards: Array.isArray(cards) ? cards.filter(isCard) : [], pending: parse(row.pending) };
  }
  const saved = parse(boardState)?.deck?.cards;
  const cards = Array.isArray(saved) ? shuffleCards(saved.filter(isCard)) : new GameManager().getState().deck.getAllCards();
  return { cards, pending: null };
}

export async function writeSecret(roomId: string, secret: DeckSecret): Promise<void> {
  const data = { cards: JSON.stringify(secret.cards), pending: secret.pending ? JSON.stringify(secret.pending) : null };
  await prisma.gameDeckSecret.upsert({ where: { roomId }, create: { roomId, ...data }, update: data });
}

// ---------- Exclusión por sala (dos robos a la vez no pueden sacar dos cartas) ----------
const locks = new Map<string, Promise<unknown>>();

export function withRoomLock<T>(roomId: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(roomId) ?? Promise.resolve();
  const run = prev.catch(() => undefined).then(fn);
  const tail = run.catch(() => undefined);
  locks.set(roomId, tail);
  void tail.then(() => {
    if (locks.get(roomId) === tail) locks.delete(roomId);
  });
  return run;
}

/** Reordena el mazo antes de robar (puede reciclar descartes): solo el rival automático. */
export type DeckReorder = (cards: GameCard[], discard: GameCard[]) => { cards: GameCard[]; discard: GameCard[] };

export interface DrawResult {
  /** null = no quedan cartas ni descartes (tablas). */
  card: GameCard | null;
  /** Cartas que quedan en el mazo tras robar, en el orden público. */
  deck: GameCard[];
  /** Descartes tras robar (vacío si hubo que reciclarlos). */
  discardPile: GameCard[];
}

/**
 * Saca la carta de arriba del mazo secreto para `color` en su turno actual.
 * Repetir la petición en el mismo turno devuelve la misma carta (reintentos, doble
 * clic). Una carta robada en un turno que ya pasó vuelve arriba del mazo.
 * `reorder` permite ordenar el mazo antes de robar (rival automático).
 */
export async function drawCard(
  room: { id: string; boardState: string; turnStartedAt: Date | null },
  color: string,
  reorder?: DeckReorder
): Promise<DrawResult> {
  const secret = await readSecret(room.id, room.boardState);
  const turnKey = room.turnStartedAt?.toISOString() ?? '';
  let discard = publicDiscard(room.boardState);

  if (secret.pending) {
    if (secret.pending.color === color && secret.pending.turnKey === turnKey) {
      return { card: secret.pending.card, deck: sortCards(secret.cards), discardPile: discard };
    }
    secret.cards.push(secret.pending.card);
    secret.pending = null;
  }

  // Mazo agotado: se recicla el descarte (como hacía el cliente al robar).
  if (secret.cards.length === 0 && discard.length > 0) {
    secret.cards = shuffleCards(discard);
    discard = [];
  }
  if (reorder) ({ cards: secret.cards, discard } = reorder(secret.cards, discard));

  const card = secret.cards.pop() ?? null;
  secret.pending = card ? { card, color, turnKey } : null;
  await writeSecret(room.id, secret);
  return { card, deck: sortCards(secret.cards), discardPile: discard };
}

/**
 * Al jugar una carta: debe ser la que robó el servidor. Devuelve el error si no lo
 * es; si coincide, la da por jugada.
 */
export async function consumePending(roomId: string, boardState: string, card: unknown): Promise<string | null> {
  const secret = await readSecret(roomId, boardState);
  const id = isCard(card) ? card.id : null;
  if (!secret.pending) return 'Roba carta antes de jugarla';
  if (!id || secret.pending.card.id !== id) return 'La carta no coincide con la robada';
  secret.pending = null;
  await writeSecret(roomId, secret);
  return null;
}

/** Guarda el orden del mazo tal como lo dejó el rival automático (némesis). */
export async function saveDeckOrder(roomId: string, boardState: string, cards: GameCard[]): Promise<void> {
  const secret = await readSecret(roomId, boardState);
  secret.cards = cards.filter(isCard);
  await writeSecret(roomId, secret);
}
