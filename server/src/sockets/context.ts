import type { Server, Socket } from 'socket.io';

export interface SocketContext {
  connectedUsers: Map<string, string>;
  /** Devuelve false (y avisa al cliente) si el socket superó el límite de eventos. */
  rateLimitCheck: (eventName: string) => boolean;
}

export type SocketRegistrar = (io: Server, socket: Socket, ctx: SocketContext) => void;
