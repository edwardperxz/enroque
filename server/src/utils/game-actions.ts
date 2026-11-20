/**
 * Acciones de partida: jugada, carta, actualización (rescate del rey) y tiempo agotado.
 *
 * Las usan los sockets de los jugadores y el rival automático del emparejamiento
 * (src/bot): los dos pasan por la misma validación, se guardan igual y se emiten
 * igual a la sala, así que para el otro jugador no hay ninguna diferencia.
 */

import { prisma, getIO } from '../index.js';
import { validateChessMove, validatePlayerInGame } from './game-validator.js';
import { endGame, finishIfOver, getFullRoom, parseJson, seatControlling, seatPlayerId } from './game-finalizer.js';
import logger from './logger.js';
import { onRoomChanged } from '../bot/driver.js';
import { consumePending, drawCard, maskDeck, withRoomLock } from './secret-deck.js';
import type { DeckReorder, DrawResult } from './secret-deck.js';

export type ActionResult = { success: boolean; error?: string; move?: unknown };

// ---------- Historial de jugadas ----------
const MOVE_QUALITIES = ['BOOK', 'GOOD', 'REGULAR', 'MISTAKE'];
/** El cliente puede mandar la calidad en minúsculas: se guarda siempre en mayúsculas. */
const normalizeQuality = (q: unknown): string => {
  const v = String(q ?? '').toUpperCase();
  return MOVE_QUALITIES.includes(v) ? v : 'REGULAR';
};

/** Jugadas de carta especial que se guardan en el historial (no mueven pieza). */
const SPECIAL_MOVE_KINDS = ['reverse', 'skip', 'restore', 'rescue'];

/**
 * Guarda una jugada de carta especial (Reverse, Skip, +2, rescate con Wild).
 * El detalle (tipo, carta, piezas recuperadas, ejército tras el Reverse) va en
 * `cardPlayed` como JSON; así no hace falta cambiar el esquema.
 */
const recordSpecialMove = async (gameId: string, event: any, playerColor: string, userId?: string) => {
  if (!event || typeof event !== 'object' || !SPECIAL_MOVE_KINDS.includes(event.kind)) return;
  const restored = Array.isArray(event.restored)
    ? event.restored.slice(0, 16).map((p: any) => ({
        type: String(p?.type ?? ''),
        color: String(p?.color ?? ''),
        square: String(p?.square ?? ''),
      }))
    : [];
  await prisma.move.create({
    data: {
      roomId: gameId,
      moveNumber: Number.isFinite(Number(event.moveNumber)) ? Number(event.moveNumber) : 0,
      playerColor: String(event.player || playerColor).toUpperCase() === 'BLACK' ? 'BLACK' : 'WHITE',
      userId: userId || undefined,
      pieceType: event.kind === 'rescue' ? 'king' : null,
      from: null,
      to: typeof event.to === 'string' ? event.to.slice(0, 4) : '',
      captured: typeof event.captured === 'string' ? event.captured.slice(0, 12) : null,
      cardPlayed: JSON.stringify({
        kind: event.kind,
        card: event.card ?? null,
        restored,
        army: event.army ?? null,
      }),
      quality: normalizeQuality(event.quality),
    },
  });
};

// getFullRoom vive en game-finalizer (lo usa endGame); se reexporta por compatibilidad.
export { getFullRoom };

type RoomRow = NonNullable<Awaited<ReturnType<typeof prisma.gameRoom.findUnique>>>;

/**
 * Sala tal como se reenvía tras cada acción: sin las filas de `moves`. El historial
 * ya viaja dentro del estado (moveHistory) y la jugada nueva va aparte; repetir
 * todas las filas en cada jugada hacía crecer el coste de una partida con el
 * cuadrado de sus jugadas. Si la partida acaba de cerrarse, se relee la sala
 * (estado y ganador).
 */
async function roomAfterAction(updated: RoomRow, newBoardState: unknown): Promise<RoomRow> {
  const phase = typeof newBoardState === 'string' ? (() => {
    try {
      return JSON.parse(newBoardState)?.phase;
    } catch {
      return null;
    }
  })() : null;
  if (phase !== 'finished' && phase !== 'draw') return updated;
  return (await prisma.gameRoom.findUnique({ where: { id: updated.id } })) ?? updated;
}

/** Jugada de pieza: valida turno, pertenencia y reglas, la guarda y la emite. */
export async function processMove(
  data: { gameId: string; move: any; playerColor: string },
  actorUserId: string | undefined
): Promise<ActionResult> {
  const { gameId, move, playerColor } = data;
  const room = await prisma.gameRoom.findUnique({ where: { id: gameId } });
  if (!room) return { success: false, error: 'Sala no encontrada' };

  // Validar que sea el turno del jugador
  if (room.currentTurn !== playerColor.toUpperCase()) return { success: false, error: 'No es tu turno' };

  // Validar que el jugador pertenezca a la partida
  if (actorUserId && !validatePlayerInGame(playerColor, room, actorUserId)) {
    console.warn(`Usuario ${actorUserId} intentó mover en partida ${gameId} donde no participa`);
    return { success: false, error: 'No eres parte de esta partida' };
  }

  // Validar reglas de ajedrez (si el movimiento incluye from/to)
  if (move.from && move.to && move.pieceType) {
    // Jugadas que le quedaban antes de esta (para la regla del jaque).
    const movesBefore = Math.max(
      room.movesRemaining ?? 0,
      typeof move.movesRemaining === 'number' ? move.movesRemaining + 1 : 0
    );
    const validation = validateChessMove(
      room.boardState,
      { from: move.from, to: move.to, pieceType: move.pieceType, captured: move.captured },
      playerColor,
      movesBefore
    );

    if (!validation.valid) {
      console.warn(`Movimiento inválido de ${playerColor} en ${gameId}: ${validation.reason} (${move.from} -> ${move.to})`);
      return { success: false, error: `Movimiento inválido: ${validation.reason}` };
    }
  }

  // Persistir el movimiento
  const newMove = await prisma.move.create({
    data: {
      roomId: gameId,
      moveNumber: move.moveNumber,
      playerColor: playerColor.toUpperCase(),
      pieceType: move.pieceType,
      from: move.from,
      to: move.to,
      captured: move.captured,
      cardPlayed: move.cardPlayed ? JSON.stringify(move.cardPlayed) : null,
      quality: normalizeQuality(move.quality),
    },
  });

  // Solo cambiar de turno cuando movesRemaining llegue a 0
  const newMovesRemaining = move.movesRemaining !== undefined ? move.movesRemaining : room.movesRemaining;
  const shouldSwitchTurn = newMovesRemaining <= 0;
  const currentTurn = playerColor.toUpperCase();
  const nextTurn = shouldSwitchTurn ? (currentTurn === 'WHITE' ? 'BLACK' : 'WHITE') : currentTurn;

  // turnStartedAt: se actualiza SOLO cuando el turno cambia de jugador
  const turnStartedAt = shouldSwitchTurn ? new Date() : undefined;

  // El orden del mazo nunca se guarda en la sala (ver secret-deck).
  const newBoardState = maskDeck(move.newBoardState) as string | undefined;
  const updated = await prisma.gameRoom.update({
    where: { id: gameId },
    data: {
      currentTurn: nextTurn,
      boardState: newBoardState || room.boardState,
      cardState: (maskDeck(move.newCardState) as string | undefined) || room.cardState,
      movesRemaining: newMovesRemaining,
      ...(turnStartedAt ? { turnStartedAt } : {}),
    },
  });

  await finishIfOver(gameId, newBoardState);

  // Emitir a todos en la sala (incluyendo el que envió)
  const state = await roomAfterAction(updated, newBoardState);
  getIO().to(`game:${gameId}`).emit('game:move', { gameId, move: newMove, state });

  onRoomChanged(gameId);
  return { success: true, move: newMove };
}

/** Carta robada (y +2 ya colocado): actualiza estado y turno, y la emite. */
export async function processCard(
  data: { gameId: string; card: any; playerColor: string },
  actorUserId: string | undefined
): Promise<ActionResult> {
  const { gameId, card, playerColor } = data;
  return withRoomLock(gameId, () => playCardLocked(gameId, card, playerColor, actorUserId));
}

async function playCardLocked(gameId: string, card: any, playerColor: string, actorUserId: string | undefined): Promise<ActionResult> {
  const room = await prisma.gameRoom.findUnique({ where: { id: gameId } });
  if (!room) return { success: false, error: 'Sala no encontrada' };

  // Solo los jugadores de la partida pueden jugar cartas (como en las jugadas)
  if (actorUserId && !validatePlayerInGame(playerColor, room, actorUserId)) {
    return { success: false, error: 'No eres parte de esta partida' };
  }

  // Validar que sea el turno del jugador
  if (typeof playerColor !== 'string' || room.currentTurn !== playerColor.toUpperCase()) {
    return { success: false, error: 'No es tu turno' };
  }

  // La carta tiene que ser la que robó el servidor para este jugador.
  const mismatch = await consumePending(gameId, room.boardState, card?.card);
  if (mismatch) return { success: false, error: mismatch };

  const newBoardState = maskDeck(card.newBoardState) as string | undefined;
  const updateData: any = { cardState: maskDeck(card.newCardState) };
  // Si el cliente envía el estado completo del juego, actualizarlo
  if (newBoardState) updateData.boardState = newBoardState;
  // Actualizar movesRemaining según el efecto de la carta
  if (card.movesRemaining !== undefined) updateData.movesRemaining = card.movesRemaining;
  // Skip y +2 terminan el turno del que saca la carta: el cliente indica
  // a quién le toca ahora para que el rival no se quede bloqueado.
  if (card.currentTurn) {
    updateData.currentTurn = card.currentTurn;
    // Si cambió el turno, reiniciar el temporizador
    updateData.turnStartedAt = new Date();
  }

  const updated = await prisma.gameRoom.update({ where: { id: gameId }, data: updateData });

  // Reverse, Skip y +2 quedan en el historial de la partida.
  await recordSpecialMove(gameId, card.event, playerColor, actorUserId);
  // Mazo agotado = tablas.
  await finishIfOver(gameId, newBoardState);

  const state = await roomAfterAction(updated, newBoardState);
  // A los demás solo les llega lo público de la carta (sin estados con el mazo del emisor).
  getIO().to(`game:${gameId}`).emit('game:play-card', { gameId, card: { card: card?.card ?? null }, state });

  onRoomChanged(gameId);
  return { success: true };
}

/** Actualización sin jugada ni carta (rescate del rey, turno cerrado antes de tiempo). */
export async function processUpdate(
  data: { gameId: string; update: any; playerColor: string },
  actorUserId: string | undefined
): Promise<ActionResult> {
  const { gameId, update, playerColor } = data;
  const room = await prisma.gameRoom.findUnique({ where: { id: gameId } });
  if (!room) return { success: false, error: 'Sala no encontrada' };

  if (room.currentTurn !== playerColor.toUpperCase()) return { success: false, error: 'No es tu turno' };

  const newBoardState = maskDeck(update.newBoardState) as string | undefined;
  const updateData: any = {};
  if (newBoardState) updateData.boardState = newBoardState;
  if (update.newCardState) updateData.cardState = maskDeck(update.newCardState);
  if (update.movesRemaining !== undefined) updateData.movesRemaining = update.movesRemaining;
  if (update.currentTurn) {
    updateData.currentTurn = update.currentTurn;
    // Si cambió el turno, reiniciar el temporizador
    updateData.turnStartedAt = new Date();
  }

  const updated = await prisma.gameRoom.update({ where: { id: gameId }, data: updateData });

  // Rescate del rey con el Wild: queda en el historial.
  await recordSpecialMove(gameId, update.event, playerColor, actorUserId);
  // Rescate imposible (sin Wild) = derrota.
  await finishIfOver(gameId, newBoardState);

  const state = await roomAfterAction(updated, newBoardState);
  getIO().to(`game:${gameId}`).emit('game:state', { gameId, state });

  onRoomChanged(gameId);
  return { success: true };
}

export type DrawActionResult = ActionResult & Partial<DrawResult>;

/**
 * Robar carta: la saca el servidor de su mazo secreto. El jugador recibe la carta y
 * el mazo/descarte públicos que quedan, y aplica el efecto en su navegador como
 * siempre; después la juega con processCard. `reorder`: solo el rival automático.
 */
export async function processDraw(
  data: { gameId: string; playerColor: string },
  actorUserId: string | undefined,
  reorder?: DeckReorder
): Promise<DrawActionResult> {
  const { gameId } = data;
  const playerColor = String(data?.playerColor ?? '').toUpperCase();
  return withRoomLock(gameId, async () => {
    const room = await prisma.gameRoom.findUnique({ where: { id: gameId } });
    if (!room) return { success: false, error: 'Sala no encontrada' };
    if (room.status !== 'PLAYING') return { success: false, error: 'La partida no está en curso' };
    if (actorUserId && !validatePlayerInGame(playerColor, room, actorUserId)) {
      return { success: false, error: 'No eres parte de esta partida' };
    }
    if (room.currentTurn !== playerColor) return { success: false, error: 'No es tu turno' };
    if (room.movesRemaining > 0) return { success: false, error: 'Ya robaste carta este turno' };

    const result = await drawCard(room, playerColor, reorder);

    // Sin cartas ni descartes: tablas (antes el cliente se quedaba sin poder seguir).
    if (!result.card) {
      let board: any = null;
      try {
        board = JSON.parse(room.boardState);
      } catch {
        board = null;
      }
      if (board) {
        board.phase = 'draw';
        board.currentCard = null;
        const boardState = JSON.stringify(board);
        await prisma.gameRoom.update({ where: { id: gameId }, data: { boardState, movesRemaining: 0 } });
        await finishIfOver(gameId, boardState);
        const state = await prisma.gameRoom.findUnique({ where: { id: gameId } });
        getIO().to(`game:${gameId}`).emit('game:state', { gameId, state });
      }
    }
    // Solo lo público: la carta robada, y el mazo (en orden fijo) y descartes que quedan.
    return { success: true, card: result.card, deck: result.deck, discardPile: result.discardPile };
  });
}

/** Rendición de quien juega con `playerColor` (sin comprobar turno). */
export async function processResign(data: { gameId: string; playerColor: string }): Promise<ActionResult> {
  const { gameId, playerColor } = data;
  const room = await prisma.gameRoom.findUnique({ where: { id: gameId } });
  if (!room) return { success: false, error: 'Sala no encontrada' };
  if (room.status !== 'PLAYING') return { success: false, error: 'La partida no está en curso' };

  // Gana quien controla el otro ejército (tras un Reverse no es el color inicial).
  const winner = playerColor.toUpperCase() === 'WHITE' ? 'BLACK' : 'WHITE';
  const swapped = !!parseJson(room.boardState)?.colorSwapped;
  const winnerId = seatPlayerId(room, seatControlling(room, winner, swapped));

  // Cierre atómico: si otro cierre se adelantó, no se vuelve a tocar el rating.
  if (!(await endGame(gameId, winnerId, 'rendición'))) {
    return { success: false, error: 'La partida no está en curso' };
  }
  return { success: true };
}

/** Límite de tiempo de un turno (el mismo que muestra el cliente). */
export const TURN_TIME_LIMIT_MS = 180_000;
const TURN_TIMEOUT_TOLERANCE_MS = 5_000;

/** Tiempo de turno agotado: el turno pasa al rival (el servidor comprueba el tiempo). */
export async function processTurnTimeout(data: { gameId: string; playerColor: string }): Promise<void> {
  const { gameId, playerColor } = data;
  const room = await prisma.gameRoom.findUnique({ where: { id: gameId } });
  if (!room) return;

  // Solo procesar si el turno coincide con el color que agotó el tiempo
  if (room.status !== 'PLAYING' || room.currentTurn !== String(playerColor).toUpperCase()) return;

  // Puede avisar cualquiera de los dos (si el que tiene el turno abandona, avisa
  // el rival), así que el servidor comprueba que el tiempo se agotó de verdad.
  if (room.turnStartedAt && Date.now() - room.turnStartedAt.getTime() < TURN_TIME_LIMIT_MS - TURN_TIMEOUT_TOLERANCE_MS) return;

  const nextTurn = String(playerColor).toUpperCase() === 'WHITE' ? 'BLACK' : 'WHITE';
  const state = await prisma.gameRoom.update({
    where: { id: gameId },
    data: { currentTurn: nextTurn, movesRemaining: 0, turnStartedAt: new Date() },
  });
  getIO().to(`game:${gameId}`).emit('game:state', { gameId, state });
  onRoomChanged(gameId);
  watchRankedAbsence(room, String(playerColor).toUpperCase());
}

// ---------- Abandono en ranked ----------
/** Margen tras perder el turno para volver a la sala antes de perder la partida. */
export const RANKED_ABSENCE_FORFEIT_MS = 30_000;
const absenceTimers = new Map<string, ReturnType<typeof setTimeout>>();
/** Ausencia vigilada por partida: quién falta y hasta cuándo puede volver. */
const absences = new Map<string, { userId: string; deadline: number }>();

/** Cancela y olvida la ausencia vigilada de una partida (al terminar por cualquier vía). */
export function clearAbsence(gameId: string): void {
  clearTimeout(absenceTimers.get(gameId));
  absenceTimers.delete(gameId);
  absences.delete(gameId);
}

/**
 * Un socket de `userId` entró en `game:X`: si era el ausente vigilado se cancela
 * la derrota y se avisa a la sala; si no, se le informa de la ausencia en curso.
 */
export function onUserJoinedGame(gameId: string, userId: string | undefined, socket?: { emit: (ev: string, data: unknown) => void }): void {
  const absence = absences.get(gameId);
  if (!absence) return;
  if (userId && absence.userId === userId) {
    clearTimeout(absenceTimers.get(gameId));
    absenceTimers.delete(gameId);
    absences.delete(gameId);
    getIO().to(`game:${gameId}`).emit('game:absence-cleared', { gameId, userId });
  } else {
    socket?.emit('game:absence', { gameId, ...absence });
  }
}

/** ¿Hay algún socket de `userId` dentro de la sala (como jugador u observador)? */
async function isUserInRoom(gameId: string, userId: string): Promise<boolean> {
  const sockets = await getIO().in(`game:${gameId}`).fetchSockets();
  return sockets.some((s: any) => s.userId === userId || s.data?.userId === userId);
}

/**
 * En ranked, si quien perdió el turno por tiempo no está en la sala, se le da
 * RANKED_ABSENCE_FORFEIT_MS para volver; si sigue fuera, gana el rival.
 */
function watchRankedAbsence(room: any, timedOutColor: string): void {
  if (room.matchType !== 'MATCHMAKED') return;
  const swapped = !!parseJson(room.boardState)?.colorSwapped;
  const loserSeat = seatControlling(room, timedOutColor, swapped);
  const loserId = seatPlayerId(room, loserSeat);
  const winnerId = seatPlayerId(room, loserSeat === 1 ? 2 : 1);
  if (!loserId || !winnerId) return;
  const gameId: string = room.id;

  void (async () => {
    if (await isUserInRoom(gameId, loserId)) return;
    const loser = await prisma.user.findUnique({ where: { id: loserId }, select: { isBot: true } });
    if (loser?.isBot) return;
    clearTimeout(absenceTimers.get(gameId));
    const deadline = Date.now() + RANKED_ABSENCE_FORFEIT_MS;
    absences.set(gameId, { userId: loserId, deadline });
    getIO().to(`game:${gameId}`).emit('game:absence', { gameId, userId: loserId, deadline });
    absenceTimers.set(
      gameId,
      setTimeout(async () => {
        absenceTimers.delete(gameId);
        absences.delete(gameId);
        try {
          if (await isUserInRoom(gameId, loserId)) {
            getIO().to(`game:${gameId}`).emit('game:absence-cleared', { gameId, userId: loserId });
            return;
          }
          await endGame(gameId, winnerId, 'abandono en ranked');
        } catch (error) {
          logger.error(`Error al dar por abandonada la partida ${gameId}:`, error);
        }
      }, RANKED_ABSENCE_FORFEIT_MS),
    );
  })().catch((error) => logger.error('Error al revisar ausencia en ranked:', error));
}
