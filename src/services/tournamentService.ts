import api from './api';

export interface Tournament {
  id: string;
  name: string;
  description: string | null;
  format: string;
  status: string;
  maxPlayers: number;
  currentRound: number;
  prize: string | null;
  createdBy: string;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  updatedAt: string;
  playerCount?: number;
  participants?: TournamentParticipant[];
  matches?: TournamentMatch[];
  creator?: { username: string };
}

export interface TournamentParticipant {
  id: string;
  tournamentId: string;
  userId: string;
  seed: number;
  wins: number;
  losses: number;
  eliminated: boolean;
  joinedAt: string;
  user: {
    id: string;
    username: string;
    rating: number;
  };
}

export interface TournamentMatch {
  id: string;
  tournamentId: string;
  round: number;
  matchNumber: number;
  player1Id: string | null;
  player2Id: string | null;
  winnerId: string | null;
  roomCode: string | null;
  status: string;
  scheduledAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

const getTournaments = async (): Promise<Tournament[]> => {
  try {
    const response = await api.get('/tournaments');
    return response.data.tournaments || [];
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al obtener torneos';
    throw new Error(message);
  }
};

const getTournament = async (id: string): Promise<Tournament> => {
  try {
    const response = await api.get(`/tournaments/${id}`);
    return response.data.tournament;
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al obtener torneo';
    throw new Error(message);
  }
};

const createTournament = async (data: {
  name: string;
  description?: string;
  format: string;
  maxPlayers: number;
}): Promise<Tournament> => {
  try {
    const response = await api.post('/tournaments', data);
    return response.data.tournament;
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al crear torneo';
    throw new Error(message);
  }
};

const joinTournament = async (id: string): Promise<TournamentParticipant> => {
  try {
    const response = await api.post(`/tournaments/${id}/join`);
    return response.data.participant;
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al unirse al torneo';
    throw new Error(message);
  }
};

const startTournament = async (id: string): Promise<Tournament> => {
  try {
    const response = await api.post(`/tournaments/${id}/start`);
    return response.data.tournament;
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al iniciar torneo';
    throw new Error(message);
  }
};

const cancelTournament = async (id: string): Promise<void> => {
  try {
    await api.post(`/tournaments/${id}/cancel`);
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al cancelar torneo';
    throw new Error(message);
  }
};

const startMatch = async (tournamentId: string, matchId: string): Promise<{ roomCode: string }> => {
  try {
    const response = await api.post(`/tournaments/${tournamentId}/matches/${matchId}/start`);
    return response.data;
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al iniciar partida';
    throw new Error(message);
  }
};

const reportMatchResult = async (tournamentId: string, matchId: string, winnerId: string): Promise<Tournament> => {
  try {
    const response = await api.post(`/tournaments/${tournamentId}/matches/${matchId}/result`, { winnerId });
    return response.data.tournament;
  } catch (error: any) {
    const message = error.response?.data?.error || 'Error al reportar resultado';
    throw new Error(message);
  }
};

export const tournamentService = {
  getTournaments,
  getTournament,
  createTournament,
  joinTournament,
  startTournament,
  cancelTournament,
  startMatch,
  reportMatchResult,
};

export default tournamentService;
