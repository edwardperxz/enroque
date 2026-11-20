import type { Server, Socket } from 'socket.io';
import type { SocketContext } from './context.js';
import { prisma } from '../index.js';
import logger from '../utils/logger.js';
import { getFullRoom, onUserJoinedGame, processCard, processDraw, processMove, processResign, processTurnTimeout, processUpdate } from '../utils/game-actions.js';
import { parseJson, seatControlling } from '../utils/game-finalizer.js';

// Un asiento con cuenta solo lo maneja su dueño autenticado. Un asiento anónimo
// (player*UserId null, player*Id = IP/sesión) no tiene identidad verificable en el
// socket, así que se permite la acción como antes.
function canActForSeat(room: any, seat: 1 | 2, uid?: string): boolean {
  const seatUser = seat === 1 ? room.player1UserId : room.player2UserId;
  if (seatUser) return !!uid && seatUser === uid;
  return true;
}

/** Usuarios con algún socket dentro de `game:X` (para el indicador «en línea»). */
async function broadcastPresence(io: Server, gameId: string): Promise<void> {
  try {
    const sockets = await io.in(`game:${gameId}`).fetchSockets();
    const userIds = [...new Set(sockets.map((s: any) => s.userId ?? s.data?.userId).filter(Boolean))];
    io.to(`game:${gameId}`).emit('game:presence', { gameId, userIds });
  } catch (error) {
    logger.error('Error al difundir presencia:', error);
  }
}

export function registerGameHandlers(io: Server, socket: Socket, ctx: SocketContext): void {
  const { rateLimitCheck } = ctx;

  // Al desconectarse, avisar a las salas de partida en las que estaba
  socket.on('disconnecting', () => {
    const games = [...socket.rooms].filter((r) => r.startsWith('game:')).map((r) => r.slice(5));
    setTimeout(() => games.forEach((g) => void broadcastPresence(io, g)), 0);
  });

  // Unirse a una sala de partida
  socket.on('game:join', async (gameId: string) => {
    // Obtener estado actual de la sala y enviarlo al cliente
    try {
      const room = await prisma.gameRoom.findUnique({
        where: { id: gameId },
        include: {
          moves: {
            orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }]
          }
        }
      });

      if (room) {
        const uid = (socket as any).userId;
        if ((room as any).allowSpectators === false && !(uid && (room.player1UserId === uid || room.player2UserId === uid))) {
          return;
        }
        socket.join(`game:${gameId}`);
        logger.info(`Socket ${socket.id} se unió a game:${gameId}`);
        socket.emit('game:state', { gameId, state: room });
        onUserJoinedGame(gameId, uid, socket);
        void broadcastPresence(io, gameId);
      } else {
        socket.join(`game:${gameId}`);
      }
    } catch (error) {
      logger.error('Error al obtener estado de la sala:', error);
    }
  });

  // Salir de una sala de partida
  socket.on('game:leave', (gameId: string) => {
    socket.leave(`game:${gameId}`);
    logger.info(`Socket ${socket.id} salió de game:${gameId}`);
    void broadcastPresence(io, gameId);
  });

  // Unirse a una sala por código
  socket.on('room:join', async (roomCode: string) => {
    try {
      const room = await prisma.gameRoom.findUnique({
        where: { roomCode }
      });

      if (room) {
        const uid = (socket as any).userId;
        if ((room as any).allowSpectators === false && !(uid && (room.player1UserId === uid || room.player2UserId === uid))) return;
        socket.join(`game:${room.id}`);
        logger.info(`Socket ${socket.id} se unió a game:${room.id}`);
        onUserJoinedGame(room.id, uid, socket);
        void broadcastPresence(io, room.id);

        // Notificar a otros en la sala que un jugador se unió
        socket.to(`game:${room.id}`).emit('player:joined', {
          roomId: room.id,
          player2Name: room.player2Name
        });

        // Salas de matchmaking/torneo: nacen en WAITING con los dos jugadores ya asignados.
        // Cuando entra uno de ellos la partida arranca (las privadas arrancan en /rooms/join).
        const userId = (socket as any).userId;
        const isParticipant = !!userId && (room.player1UserId === userId || room.player2UserId === userId);
        let started = false;
        if (room.status === 'WAITING' && room.player2Id && isParticipant) {
          const res = await prisma.gameRoom.updateMany({
            where: { id: room.id, status: 'WAITING' },
            data: { status: 'PLAYING', startedAt: new Date() }
          });
          started = res.count > 0;
        }

        // Enviar estado actual de la sala (a toda la sala si acaba de arrancar)
        const fullRoom = await prisma.gameRoom.findUnique({
          where: { id: room.id },
          include: {
            moves: {
              orderBy: [{ moveNumber: 'asc' }, { timestamp: 'asc' }]
            }
          }
        });

        if (fullRoom) {
          if (started) {
            io.to(`game:${room.id}`).emit('game:state', { gameId: room.id, state: fullRoom });
          } else {
            socket.emit('game:state', { gameId: room.id, state: fullRoom });
          }
        }
      }
    } catch (error) {
      logger.error('Error al unirse a la sala:', error);
    }
  });

  // Jugadas, cartas, rescates, rendición y tiempo agotado: misma lógica que usa
  // el rival automático del emparejamiento (utils/game-actions).
  socket.on('game:move', async (data, callback) => {
    if (!rateLimitCheck('game:move')) {
      if (callback) callback({ success: false, error: 'Rate limit excedido' });
      return;
    }
    try {
      const result = await processMove(data, (socket as any).userId);
      if (callback) callback(result);
    } catch (error) {
      logger.error('Error al procesar movimiento:', error);
      if (callback) callback({ success: false, error: 'Error al procesar movimiento' });
    }
  });

  // Robar carta: la saca el servidor de su mazo secreto (el navegador no conoce el orden)
  socket.on('game:draw', async (data, callback) => {
    if (!rateLimitCheck('game:draw')) {
      if (callback) callback({ success: false, error: 'Rate limit excedido' });
      return;
    }
    try {
      const result = await processDraw(data, (socket as any).userId);
      if (callback) callback(result);
    } catch (error) {
      logger.error('Error al robar carta:', error);
      if (callback) callback({ success: false, error: 'Error al robar carta' });
    }
  });

  // Carta del juego jugada
  socket.on('game:play-card', async (data, callback) => {
    if (!rateLimitCheck('game:play-card')) {
      if (callback) callback({ success: false, error: 'Rate limit excedido' });
      return;
    }
    try {
      const result = await processCard(data, (socket as any).userId);
      if (callback) callback(result);
    } catch (error) {
      logger.error('Error al procesar carta del juego:', error);
      if (callback) callback({ success: false, error: 'Error al procesar carta' });
    }
  });

  // Actualización de estado sin movimiento ni carta (rescate del rey)
  socket.on('game:update', async (data, callback) => {
    if (!rateLimitCheck('game:update')) {
      if (callback) callback({ success: false, error: 'Rate limit excedido' });
      return;
    }
    try {
      const result = await processUpdate(data, (socket as any).userId);
      if (callback) callback(result);
    } catch (error) {
      logger.error('Error al actualizar el estado:', error);
      if (callback) callback({ success: false, error: 'Error al actualizar el estado' });
    }
  });

  // Rendición (no valida turno — cualquiera puede rendirse en cualquier momento)
  socket.on('game:resign', async (data, callback) => {
    try {
      const uid = (socket as any).userId;
      const room = data?.gameId ? await prisma.gameRoom.findUnique({ where: { id: data.gameId } }) : null;
      if (!room) { if (callback) callback({ success: false, error: 'Sala no encontrada' }); return; }
      const swapped = !!parseJson(room.boardState)?.colorSwapped;
      const seat = seatControlling(room, String(data.playerColor), swapped);
      if (!canActForSeat(room, seat, uid)) {
        if (callback) callback({ success: false, error: 'No puedes rendirte por ese jugador' });
        return;
      }
      const result = await processResign(data);
      if (callback) callback(result);
    } catch (error) {
      logger.error('Error al procesar rendición:', error);
      if (callback) callback({ success: false, error: 'Error al procesar rendición' });
    }
  });

  // Sincronizar estado completo del juego
  socket.on('game:sync', async (data) => {
    try {
      const room = await getFullRoom(data?.gameId);
      if (room) socket.emit('game:state', { gameId: data.gameId, state: room });
    } catch (error) {
      logger.error('Error al sincronizar estado:', error);
    }
  });

  // Tiempo de turno agotado — cambiar turno al rival
  socket.on('game:turn-timeout', async (data) => {
    try {
      const uid = (socket as any).userId;
      const room = data?.gameId ? await prisma.gameRoom.findUnique({ where: { id: data.gameId } }) : null;
      if (!room) return;
      const seat = seatControlling(room, String(data.playerColor), !!parseJson(room.boardState)?.colorSwapped);
      if (!canActForSeat(room, seat, uid)) return;
      await processTurnTimeout(data);
    } catch (error) {
      logger.error('Error al procesar timeout de turno:', error);
    }
  });
}
