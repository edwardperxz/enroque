import api from './api';
import { socketService } from './socketService';

export interface FriendUser {
  id: string;
  /** Id del usuario amigo (en la lista de amigos `id` es el de la amistad). */
  userId?: string;
  username: string;
  rating: number;
  gamesPlayed: number;
  gamesWon: number;
  gamesLost: number;
  online?: boolean;
}

export interface FriendshipRequest {
  id: string;
  fromUser: FriendUser;
  createdAt: string;
}

const sendFriendRequest = async (username: string): Promise<void> => {
  try {
    await api.post('/friends/request', { receiverUsername: username });
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al enviar solicitud de amistad';
    throw new Error(message);
  }
};

const acceptFriendRequest = async (friendshipId: string): Promise<FriendUser> => {
  try {
    const response = await api.post(`/friends/accept/${friendshipId}`);
    return response.data;
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al aceptar solicitud de amistad';
    throw new Error(message);
  }
};

const rejectFriendRequest = async (friendshipId: string): Promise<void> => {
  try {
    await api.post(`/friends/reject/${friendshipId}`);
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al rechazar solicitud de amistad';
    throw new Error(message);
  }
};

const removeFriend = async (friendshipId: string): Promise<void> => {
  try {
    await api.delete(`/friends/${friendshipId}`);
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al eliminar amigo';
    throw new Error(message);
  }
};

const getFriendsList = async (): Promise<FriendUser[]> => {
  try {
    const response = await api.get('/friends');
    const items = response.data.friends || [];
    // Backend devuelve { id: friendshipId, friend: { ...user... }, status, acceptedAt }
    // Mapeamos a FriendUser plano, usando el friendshipId como id para poder eliminar
    return items.map((item: any) => ({
      id: item.id, // friendshipId — necesario para removeFriend
      userId: item.friend?.id, // id del usuario — necesario para invitarle
      username: item.friend?.username || '',
      rating: item.friend?.rating || 0,
      gamesPlayed: item.friend?.gamesPlayed || 0,
      gamesWon: item.friend?.gamesWon || 0,
      gamesLost: item.friend?.gamesLost || 0,
      online: item.friend?.online || false,
    }));
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al obtener lista de amigos';
    throw new Error(message);
  }
};

const getPendingRequests = async (): Promise<FriendshipRequest[]> => {
  try {
    const response = await api.get('/friends/requests');
    // Backend devuelve { id, requester: { ...user... }, status, createdAt }
    return (response.data.requests || [])
      .filter((r: any) => r.requester)
      .map((r: any) => ({
        id: r.id,
        fromUser: {
          id: r.requester.id,
          username: r.requester.username || '',
          rating: r.requester.rating || 0,
          gamesPlayed: r.requester.gamesPlayed || 0,
          gamesWon: r.requester.gamesWon || 0,
          gamesLost: r.requester.gamesLost || 0,
        },
        createdAt: r.createdAt,
      }));
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al obtener solicitudes pendientes';
    throw new Error(message);
  }
};

const searchUsers = async (query: string): Promise<FriendUser[]> => {
  try {
    const response = await api.get('/friends/search', { params: { q: query } });
    return response.data.users || [];
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al buscar usuarios';
    throw new Error(message);
  }
};

const getPendingCount = async (): Promise<number> => {
  try {
    const response = await api.get('/friends/requests');
    return (response.data.requests || []).length;
  } catch (error: any) {
    console.error('Error al obtener cantidad de solicitudes pendientes:', error);
    return 0;
  }
};

const getOnlineUsers = async (): Promise<FriendUser[]> => {
  try {
    const response = await api.get('/users/online');
    return response.data.users || [];
  } catch (error) {
    console.error('Error getting online users:', error);
    return [];
  }
};

const challengeFriend = async (friendId: string): Promise<string> => {
  try {
    // Crear sala privada (el servidor la asigna al usuario del token)
    const response = await api.post('/rooms/create', {
      playerColor: 'white',
      allowSpectators: true,
    });
    const { roomId, roomCode } = response.data;

    // Sesión de sala para la sala de espera y la partida
    localStorage.setItem('roomId', roomId);
    localStorage.setItem('roomCode', roomCode);
    localStorage.setItem('playerColor', response.data.playerColor || 'WHITE');

    // Avisar al amigo (el servidor añade quién invita a partir del token del socket)
    socketService.send('game:invite', {
      toUserId: friendId,
      roomCode,
      matchType: 'PRIVATE',
    });

    return roomCode;
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al crear sala y desafiar amigo';
    throw new Error(message);
  }
};

export const friendService = {
  sendFriendRequest,
  acceptFriendRequest,
  rejectFriendRequest,
  removeFriend,
  getFriendsList,
  getPendingRequests,
  searchUsers,
  getPendingCount,
  getOnlineUsers,
  challengeFriend,
};

export default friendService;
