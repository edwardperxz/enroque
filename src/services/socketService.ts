import { io, Socket } from 'socket.io-client';
import { TIMEOUTS, getSocketUrl } from '../config/constants';

const SOCKET_URL = getSocketUrl();

class SocketService {
  private socket: Socket | null = null;
  private listeners: Map<string, Set<(...args: any[]) => void>> = new Map();
  private currentPing: number = 0;
  private pingInterval: ReturnType<typeof setInterval> | null = null;

  connect(accessToken?: string): Socket {
    // Reutilizar el socket si ya está conectado O conectándose: llamar a connect() desde
    // varias pantallas no debe abrir sockets duplicados (ni perder las salas unidas). El
    // cambio de usuario pasa por logout → disconnect(), que lo cierra.
    if (this.socket && (this.socket.connected || this.socket.active)) {
      return this.socket;
    }
    // Socket muerto (reintentos agotados): cerrarlo sin perder los listeners locales
    if (this.socket) {
      this.stopPingMeasurement();
      this.socket.removeAllListeners();
      this.socket.disconnect();
    }

    this.socket = io(SOCKET_URL, {
      transports: ['websocket'], // WebSocket puro para mínima latencia
      reconnection: true,
      reconnectionAttempts: TIMEOUTS.SOCKET_RECONNECT_ATTEMPTS,
      reconnectionDelay: TIMEOUTS.SOCKET_RECONNECT_DELAY,
      reconnectionDelayMax: TIMEOUTS.SOCKET_RECONNECT_DELAY_MAX,
      timeout: TIMEOUTS.SOCKET_CONNECT_TIMEOUT,
      forceNew: true,
      // En cada (re)conexión se envía el token vigente: el access token se renueva
      // periódicamente y uno caducado dejaría el socket como anónimo.
      auth: (cb) => cb(this.authPayload(accessToken)),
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

  /**
   * Reenvía TODOS los eventos del servidor a los listeners locales (socketService.on).
   * Antes solo se reenviaban algunos eventos de partida, así que matchmaking:*, las
   * invitaciones y las notificaciones en tiempo real nunca llegaban a la UI.
   */
  private authPayload(fallback?: string): { token?: string } {
    let token: string | null | undefined;
    try { token = localStorage.getItem('accessToken'); } catch { token = null; }
    token = token || fallback;
    return token ? { token } : {};
  }

  private setupGameListeners() {
    if (!this.socket) return;
    this.socket.onAny((event: string, ...args: any[]) => {
      this.emit(event, ...args);
    });
  }

  disconnect() {
    if (this.socket) {
      this.stopPingMeasurement();
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
      // Los listeners locales se conservan: son de componentes montados (cabecera,
      // notificaciones) que se vuelven a enganchar solos al siguiente connect().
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
    if (this.socket) { // en búfer si aún está conectando
      this.socket.emit('game:join', gameId);
    }
  }

  // Salir de una sala de juego
  leaveGame(gameId: string) {
    if (this.socket) { // en búfer si aún está conectando
      this.socket.emit('game:leave', gameId);
    }
  }

  // Unirse a una sala por código
  joinRoom(roomCode: string) {
    if (this.socket) { // en búfer si aún está conectando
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

  /**
   * Robar carta: la elige el servidor (el orden del mazo no llega al navegador).
   * Devuelve la carta y el mazo/descarte públicos que quedan; card null = sin cartas.
   */
  drawCard(gameId: string, playerColor: string): Promise<{ card: any | null; deck: any[]; discardPile: any[] }> {
    return new Promise((resolve, reject) => {
      if (!this.socket?.connected) {
        reject(new Error('Socket no conectado'));
        return;
      }
      const timer = setTimeout(() => reject(new Error('Timeout esperando confirmación')), TIMEOUTS.SOCKET_ACK_TIMEOUT);
      this.socket.emit('game:draw', { gameId, playerColor }, (response: any) => {
        clearTimeout(timer);
        if (response?.success) {
          resolve({ card: response.card ?? null, deck: response.deck ?? [], discardPile: response.discardPile ?? [] });
        } else {
          reject(new Error(response?.error || 'Error al robar carta'));
        }
      });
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
    if (this.socket) { // en búfer si aún está conectando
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
  private emit(event: string, ...args: any[]) {
    const eventListeners = this.listeners.get(event);
    if (eventListeners) {
      // Copia: un callback puede quitarse a sí mismo (off) mientras se recorre el Set
      [...eventListeners].forEach(callback => callback(...args));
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
