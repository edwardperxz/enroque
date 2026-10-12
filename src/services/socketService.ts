import { io, Socket } from 'socket.io-client';
import { TIMEOUTS, getSocketUrl } from '../config/constants';

const SOCKET_URL = getSocketUrl();

class SocketService {
  private socket: Socket | null = null;
  private listeners: Map<string, Set<(...args: any[]) => void>> = new Map();
  private currentPing: number = 0;
  private pingInterval: ReturnType<typeof setInterval> | null = null;

  connect(accessToken?: string): Socket {
    if (this.socket?.connected) {
      return this.socket;
    }

    // Construir payload de autenticación para el handshake
    const auth = accessToken ? { token: accessToken } : undefined;

    this.socket = io(SOCKET_URL, {
      transports: ['websocket'], // WebSocket puro para mínima latencia
      reconnection: true,
      reconnectionAttempts: TIMEOUTS.SOCKET_RECONNECT_ATTEMPTS,
      reconnectionDelay: TIMEOUTS.SOCKET_RECONNECT_DELAY,
      reconnectionDelayMax: TIMEOUTS.SOCKET_RECONNECT_DELAY_MAX,
      timeout: TIMEOUTS.SOCKET_CONNECT_TIMEOUT,
      forceNew: true,
      auth,
    });

    this.socket.on('connect', () => {
      console.log('[Socket] Conectado:', this.socket?.id);
      this.emit('connected', { socketId: this.socket?.id });
      this.startPingMeasurement();
    });

    this.socket.on('disconnect', (reason) => {
      console.log('[Socket] Desconectado:', reason);
      this.emit('disconnected', { reason });
    });

    this.socket.on('connect_error', (error) => {
      console.error('[Socket] Error de conexión:', error.message);
      this.emit('connect_error', { error });
    });

    this.socket.on('reconnect', (attemptNumber) => {
      console.log('[Socket] Reconectado después de', attemptNumber, 'intentos');
      this.emit('reconnected', { attemptNumber });
    });

    // Registrar listeners globales para eventos del juego
    this.setupGameListeners();

    return this.socket;
  }

  private setupGameListeners() {
    if (!this.socket) return;

    this.socket.on('game:move', (data) => {
      this.emit('game:move', data);
    });

    this.socket.on('game:play-card', (data) => {
      this.emit('game:play-card', data);
    });

    this.socket.on('game:state', (data) => {
      this.emit('game:state', data);
    });

    this.socket.on('game:chat', (data) => {
      this.emit('game:chat', data);
    });

    this.socket.on('player:joined', (data) => {
      this.emit('player:joined', data);
    });
  }

  disconnect() {
    if (this.socket) {
      this.stopPingMeasurement();
      this.socket.disconnect();
      this.socket = null;
      this.listeners.clear();
    }
  }

  // Medir ping periódicamente
  private startPingMeasurement() {
    this.stopPingMeasurement();
    // Medir ping cada 10 segundos
    this.pingInterval = setInterval(() => {
      if (!this.socket?.connected) return;
      const start = Date.now();
      this.socket.emit('ping', () => {
        this.currentPing = Date.now() - start;
      });
    }, 10000);
    // Medición inmediata
    const start = Date.now();
    this.socket?.emit('ping', () => {
      this.currentPing = Date.now() - start;
    });
  }

  private stopPingMeasurement() {
    if (this.pingInterval) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
    this.currentPing = 0;
  }

  // Unirse a una sala de juego
  joinGame(gameId: string) {
    if (this.socket?.connected) {
      this.socket.emit('game:join', gameId);
    }
  }

  // Salir de una sala de juego
  leaveGame(gameId: string) {
    if (this.socket?.connected) {
      this.socket.emit('game:leave', gameId);
    }
  }

  // Unirse a una sala por código
  joinRoom(roomCode: string) {
    if (this.socket?.connected) {
      this.socket.emit('room:join', roomCode);
    }
  }

  // Enviar movimiento con ACK y estado del tablero
  sendMove(gameId: string, move: any, playerColor: string): Promise<any> {
    return new Promise((resolve, reject) => {
      if (!this.socket?.connected) {
        reject(new Error('Socket no conectado'));
        return;
      }

      const startTime = performance.now();

      this.socket.emit('game:move', {
        gameId,
        move,
        playerColor
      }, (response: any) => {
        const latency = performance.now() - startTime;
        console.log(`[Socket] Movimiento confirmado en ${latency.toFixed(2)}ms`);

        if (response.success) {
          resolve(response);
        } else {
          reject(new Error(response.error || 'Error al procesar movimiento'));
        }
      });

      // Timeout de 5 segundos
      setTimeout(() => {
        reject(new Error('Timeout esperando confirmación del servidor'));
      }, TIMEOUTS.SOCKET_ACK_TIMEOUT);
    });
  }

  // Enviar carta del juego jugada
  sendPlayCard(gameId: string, card: any, playerColor: string): Promise<any> {
    return new Promise((resolve, reject) => {
      if (!this.socket?.connected) {
        reject(new Error('Socket no conectado'));
        return;
      }

      this.socket.emit('game:play-card', {
        gameId,
        card,
        playerColor
      }, (response: any) => {
        if (response.success) {
          resolve(response);
        } else {
          reject(new Error(response.error || 'Error al procesar carta'));
        }
      });

      setTimeout(() => {
        reject(new Error('Timeout esperando confirmación'));
      }, TIMEOUTS.SOCKET_ACK_TIMEOUT);
    });
  }

  // Empujar un estado completo sin que haya movimiento ni carta de por medio
  // (rescate del rey, fin de partida).
  sendUpdate(gameId: string, update: any, playerColor: string): Promise<any> {
    return new Promise((resolve, reject) => {
      if (!this.socket?.connected) {
        reject(new Error('Socket no conectado'));
        return;
      }

      this.socket.emit('game:update', {
        gameId,
        update,
        playerColor
      }, (response: any) => {
        if (response.success) {
          resolve(response);
        } else {
          reject(new Error(response.error || 'Error al actualizar el estado'));
        }
      });

      setTimeout(() => {
        reject(new Error('Timeout esperando confirmación'));
      }, TIMEOUTS.SOCKET_ACK_TIMEOUT);
    });
  }

  // Solicitar sincronización de estado
  requestSync(gameId: string) {
    if (this.socket?.connected) {
      this.socket.emit('game:sync', { gameId });
    }
  }

  // Notificar al servidor que se acabó el tiempo del turno
  sendTurnTimeout(gameId: string, playerColor: string) {
    if (this.socket?.connected) {
      this.socket.emit('game:turn-timeout', { gameId, playerColor });
    }
  }

  // Enviar mensaje de chat
  sendChat(gameId: string, message: string, username: string, userId?: string) {
    if (this.socket?.connected) {
      this.socket.emit('game:chat', { gameId, message, username, userId });
    }
  }

  // Enviar mensaje genérico al servidor
  send(event: string, data: any) {
    if (this.socket?.connected) {
      this.socket.emit(event, data);
    }
  }

  // Registrar listener para un evento
  on(event: string, callback: (...args: any[]) => void) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(callback);
  }

  // Remover listener
  off(event: string, callback: (...args: any[]) => void) {
    const eventListeners = this.listeners.get(event);
    if (eventListeners) {
      eventListeners.delete(callback);
    }
  }

  // Remover todos los listeners de un evento
  offAll(event: string) {
    this.listeners.delete(event);
  }

  // Emitir evento a los listeners registrados
  private emit(event: string, data?: any) {
    const eventListeners = this.listeners.get(event);
    if (eventListeners) {
      eventListeners.forEach(callback => callback(data));
    }
  }

  // Verificar si está conectado
  isConnected(): boolean {
    return this.socket?.connected || false;
  }

  // Obtener latencia (ping)
  getPing(): number {
    return this.currentPing;
  }
}

// Exportar instancia singleton
export const socketService = new SocketService();
export default socketService;
