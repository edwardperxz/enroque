import type { Server, Socket } from 'socket.io';
import type { SocketContext } from './context.js';
import { prisma } from '../index.js';
import logger from '../utils/logger.js';
import { ROOM_STATUS } from '../config/constants.js';
import { generateRoomCode, buildInitialBoardState, INITIAL_CARD_STATE } from '../routes/room.routes.js';

const REMATCH_TTL_MS = 60_000;

/** Revanchas propuestas y aún sin responder: gameId → proponente y temporizador de caducidad. */
const pendingRematches = new Map<string, { from: string; timer: NodeJS.Timeout }>();
/** Salas ya revanchadas (o en proceso): evita crear dos salas nuevas. */
const rematched = new Set<string>();

/** Emite solo a los sockets de los dos jugadores (la sala `game:X` incluye espectadores). */
const emitToPlayers = (io: Server, room: { player1UserId: string | null; player2UserId: string | null }, event: string, payload: unknown) => {
  for (const s of io.sockets.sockets.values()) {
    const uid = (s as any).userId ?? s.data?.userId;
    if (uid && (uid === room.player1UserId || uid === room.player2UserId)) s.emit(event, payload);
  }
};

/** Partida terminada, privada y entre dos cuentas en la que participa el usuario. */
const rematchableRoom = async (gameId: unknown, userId: string | undefined) => {
  if (typeof gameId !== 'string' || !userId) return null;
  const room = await prisma.gameRoom.findUnique({ where: { id: gameId } });
  if (!room || room.status !== ROOM_STATUS.FINISHED || room.matchType !== 'PRIVATE') return null;
  if (!room.player1UserId || !room.player2UserId) return null;
  if (room.player1UserId !== userId && room.player2UserId !== userId) return null;
  return room;
};

/**
 * Revancha en partidas privadas: un jugador la propone, el rival acepta o rechaza.
 * Al aceptar se crea una sala nueva ya en juego con los colores invertidos y ambos
 * reciben `game:rematch-ready` con el código para navegar a ella.
 */
export function registerRematch(io: Server, socket: Socket, ctx: SocketContext): void {
  const { rateLimitCheck } = ctx;
  const uidOf = () => ((socket as any).userId ?? socket.data?.userId) as string | undefined;

  const clearPending = (gameId: string) => {
    const p = pendingRematches.get(gameId);
    if (p) clearTimeout(p.timer);
    pendingRematches.delete(gameId);
  };

  const createRematch = async (room: NonNullable<Awaited<ReturnType<typeof rematchableRoom>>>) => {
    if (rematched.has(room.id)) return;
    rematched.add(room.id);
    try {
      // Mismos asientos, colores invertidos respecto a la partida anterior
      const p1WasBlack = String(room.player1Color).toUpperCase() === 'BLACK';
      const now = new Date();
      const newRoom = await prisma.gameRoom.create({
        data: {
          roomCode: await generateRoomCode(),
          status: ROOM_STATUS.PLAYING,
          matchType: 'PRIVATE',
          player1Id: room.player1UserId!,
          player1UserId: room.player1UserId,
          player1Name: room.player1Name,
          player1Color: p1WasBlack ? 'WHITE' : 'BLACK',
          player2Id: room.player2UserId!,
          player2UserId: room.player2UserId,
          player2Name: room.player2Name,
          player2Color: p1WasBlack ? 'BLACK' : 'WHITE',
          boardState: buildInitialBoardState(),
          cardState: INITIAL_CARD_STATE,
          movesRemaining: 0,
          currentTurn: 'WHITE',
          startedAt: now,
          turnStartedAt: now,
        },
      });
      emitToPlayers(io, room, 'game:rematch-ready', { gameId: room.id, roomId: newRoom.id, roomCode: newRoom.roomCode });
    } catch (error) {
      rematched.delete(room.id);
      logger.error('Error al crear la revancha:', error);
    }
  };

  socket.on('game:rematch-offer', async (data) => {
    if (!rateLimitCheck('game:rematch-offer')) return;
    const userId = uidOf();
    try {
      const room = await rematchableRoom(data?.gameId, userId);
      if (!room || rematched.has(room.id)) return;
      const pending = pendingRematches.get(room.id);
      if (pending && pending.from !== userId) {
        // Oferta cruzada: ambos quieren revancha, equivale a aceptar
        clearPending(room.id);
        await createRematch(room);
        return;
      }
      if (pending) {
        // Reoferta del mismo usuario: se reenvía (renueva la caducidad)
        clearPending(room.id);
      }
      const timer = setTimeout(() => {
        if (pendingRematches.get(room.id)?.timer !== timer) return;
        pendingRematches.delete(room.id);
        emitToPlayers(io, room, 'game:rematch-declined', { gameId: room.id, reason: 'expired' });
      }, REMATCH_TTL_MS);
      pendingRematches.set(room.id, { from: userId!, timer });
      emitToPlayers(io, room, 'game:rematch-offered', { gameId: room.id, fromUserId: userId });
    } catch (error) {
      logger.error('Error al proponer revancha:', error);
    }
  });

  socket.on('game:rematch-decline', async (data) => {
    const userId = uidOf();
    const room = await rematchableRoom(data?.gameId, userId).catch(() => null);
    const from = room && pendingRematches.get(room.id)?.from;
    if (!room || !from || from === userId) return;
    clearPending(room.id);
    emitToPlayers(io, room, 'game:rematch-declined', { gameId: room.id });
  });

  socket.on('game:rematch-accept', async (data) => {
    if (!rateLimitCheck('game:rematch-accept')) return;
    const userId = uidOf();
    try {
      const room = await rematchableRoom(data?.gameId, userId);
      const from = room && pendingRematches.get(room.id)?.from;
      if (!room || !from || from === userId) return;
      clearPending(room.id);
      await createRematch(room);
    } catch (error) {
      logger.error('Error al crear la revancha:', error);
    }
  });

  // Si el proponente se desconecta o sale, su oferta se cancela
  socket.on('disconnect', () => {
    const userId = uidOf();
    if (!userId) return;
    for (const [gameId, p] of [...pendingRematches]) {
      if (p.from !== userId) continue;
      clearPending(gameId);
      prisma.gameRoom.findUnique({ where: { id: gameId } })
        .then((room) => { if (room) emitToPlayers(io, room, 'game:rematch-declined', { gameId, reason: 'cancelled' }); })
        .catch(() => {});
    }
  });
}
