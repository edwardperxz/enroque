import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import api from '../services/api';
import socketService from '../services/socketService';

export interface User {
  id: string;
  username: string;
  email: string;
  rating: number;
  gamesPlayed: number;
  gamesWon: number;
  gamesLost: number;
  ratingPeak: number;
  createdAt: string;
  /** Días seguidos con partida online (0 si se rompió). */
  dayStreak?: number;
  bestDayStreak?: number;
  playedToday?: boolean;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (identifier: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (data: Partial<{ username: string; email: string }>) => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Verificar si hay un usuario autenticado al cargar
  useEffect(() => {
    const checkAuth = async () => {
      const token = localStorage.getItem('accessToken');

      if (!token) {
        setLoading(false);
        return;
      }

      try {
        const response = await api.get('/auth/me');
        setUser(response.data.user);
      } catch (error) {
        // Token inválido o expirado, intentar renovar
        // El refresh token se envía automáticamente como cookie httpOnly
        try {
          const response = await api.post('/auth/refresh', {});
          const { accessToken: newAccessToken } = response.data;
          localStorage.setItem('accessToken', newAccessToken);

          // Obtener usuario con el nuevo token
          const userResponse = await api.get('/auth/me');
          setUser(userResponse.data.user);
        } catch {
          // Refresh token también inválido, limpiar todo
          localStorage.removeItem('accessToken');
          setUser(null);
        }
      } finally {
        setLoading(false);
      }
    };

    checkAuth();
  }, []);

  // Socket en tiempo real mientras haya sesión: así llegan invitaciones, avisos de torneo y
  // notificaciones en cualquier pantalla (las páginas de juego reutilizan esta conexión).
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    socketService.connect(localStorage.getItem('accessToken') || undefined);
  }, [userId]);

  const login = async (identifier: string, password: string) => {
    const response = await api.post('/auth/login', { identifier, password });
    const { user: userData, accessToken } = response.data;

    // Access token en localStorage, refresh token en cookie httpOnly
    localStorage.setItem('accessToken', accessToken);

    setUser(userData);
  };

  const register = async (username: string, email: string, password: string) => {
    const response = await api.post('/auth/register', { username, email, password });
    const { user: userData, accessToken } = response.data;

    // Access token en localStorage, refresh token en cookie httpOnly
    localStorage.setItem('accessToken', accessToken);

    setUser(userData);
  };

  const logout = async () => {
    try {
      // El refresh token se envía automáticamente como cookie httpOnly
      await api.post('/auth/logout', {});
    } catch (error) {
      console.error('Error al cerrar sesión:', error);
    } finally {
      localStorage.removeItem('accessToken');
      socketService.disconnect();
      setUser(null);
    }
  };

  const updateProfile = async (data: Partial<{ username: string; email: string }>) => {
    const response = await api.put('/auth/profile', data);
    setUser(response.data.user);
  };

  const refreshUser = async () => {
    try {
      const response = await api.get('/auth/me');
      setUser(response.data.user);
    } catch (error) {
      console.error('Error al refrescar usuario:', error);
    }
  };

  const value: AuthContextType = {
    user,
    loading,
    isAuthenticated: !!user,
    login,
    register,
    logout,
    updateProfile,
    refreshUser
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth debe usarse dentro de un AuthProvider');
  }
  return context;
};
