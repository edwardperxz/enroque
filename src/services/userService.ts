import api from './api';

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  rating: number;
  gamesPlayed: number;
  gamesWon: number;
  gamesLost: number;
  gamesDrawn: number;
  ratingPeak: number;
  winRate: number;
  currentStreak: number;
  bestStreak: number;
  /** Días seguidos con al menos una partida online (0 si se rompió). */
  dayStreak: number;
  bestDayStreak: number;
  /** Si ya jugó hoy; si no, la racha de días se pierde al acabar el día. */
  playedToday: boolean;
  totalCaptures: number;
  totalKingCaptures: number;
  favoritePiece: string;
  createdAt: string;
}

export interface RankingEntry {
  rank: number;
  id: string;
  name: string;
  rating: number;
  wins: number;
  games: number;
  losses: number;
  draws: number;
  winRate: number;
  peakRating: number;
  streak: number;
  dayStreak: number;
  bestDayStreak: number;
  playedToday: boolean;
}

export interface MatchRecord {
  id: string;
  date: string;
  opponent: string | null;
  result: 'win' | 'loss' | 'draw';
  ratingChange: number | null;
  movesCount: number;
  duration: number;
  matchColor?: 'white' | 'black';
  /** FINISHED o ABANDONED (cerrada por inactividad). */
  status?: string;
  /** CHECKMATE, DRAW, SURRENDER, ABANDON, TIMEOUT, INACTIVITY */
  endReason?: string | null;
  /** PRIVATE, MATCHMAKED (ranked), UNRANKED */
  matchType?: string | null;
}

export const getMyProfile = async (): Promise<UserProfile> => {
  const response = await api.get('/users/me');
  return response.data;
};

export const updateMyProfile = async (data: { username?: string; email?: string }): Promise<UserProfile> => {
  const response = await api.put('/users/me', data);
  return response.data;
};

export interface RankingsPage {
  entries: RankingEntry[];
  total: number;
  myRank?: RankingEntry;
}

export const getRankings = async (offset = 0, limit = 10): Promise<RankingsPage> => {
  const response = await api.get(`/users/rankings?offset=${offset}&limit=${limit}`);
  return response.data;
};

export const getPublicProfile = async (userId: string): Promise<UserProfile> => {
  const response = await api.get(`/users/${userId}`);
  return response.data;
};

export const getMatchHistory = async (limit = 20): Promise<MatchRecord[]> => {
  const response = await api.get(`/users/me/history?limit=${limit}`);
  return response.data;
};

export const userService = {
  getMyProfile,
  updateMyProfile,
  getRankings,
  getPublicProfile,
  getMatchHistory,
};

export default userService;
