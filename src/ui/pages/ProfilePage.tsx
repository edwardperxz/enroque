import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { soundManager } from '../../services/soundManager';
import userService, { UserProfile } from '../../services/userService';
import { GameController, Trophy, Skull, Handshake, Fire, Star, CalendarCheck, CalendarStar, WarningCircle } from '@phosphor-icons/react';
import BackButton from '../components/BackButton';
import { PageHeader } from '../components/PageHeader';

const DEFAULT_STATS: UserProfile = {
  id: '',
  username: 'Jugador',
  email: '',
  rating: 300,
  gamesPlayed: 0,
  gamesWon: 0,
  gamesLost: 0,
  gamesDrawn: 0,
  ratingPeak: 300,
  winRate: 0,
  currentStreak: 0,
  bestStreak: 0,
  dayStreak: 0,
  bestDayStreak: 0,
  playedToday: false,
  totalCaptures: 0,
  totalKingCaptures: 0,
  favoritePiece: '—',
  createdAt: '',
};

export const ProfilePage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_STATS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    soundManager.init();
    loadProfile();
  }, []);

  const loadProfile = async () => {
    try {
      setLoading(true);
      const data = await userService.getMyProfile();
      setProfile(data);
    } catch (err: any) {
      console.error('Error loading profile:', err);
      // Fallback to auth context and localStorage
      const name = user?.username || localStorage.getItem('playerName') || 'Jugador';
      setProfile(prev => ({ ...prev, username: name }));
    } finally {
      setLoading(false);
    }
  };

  const getInitial = (name: string): string => name.charAt(0).toUpperCase();

  const StatCard: React.FC<{ icon: React.ReactNode; label: string; value: string | number; color?: string }> = ({
    icon, label, value, color = 'var(--color-card-yellow)'
  }) => (
    <div className="profile-stat-card">
      <div className="profile-stat-icon" style={{ color }}>{icon}</div>
      <div className="profile-stat-value">{value}</div>
      <div className="profile-stat-label">{label}</div>
    </div>
  );

  if (loading) {
    return (
      <div className="profile-page">
        <div className="profile-container">
          <div className="loading-state">{t('profile:loading')}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="profile-page">
      <div className="profile-container">
        <BackButton to="/dashboard" />

        {error && (
          <div className="dashboard-error" role="alert">
            <span>{error}</span>
            <button onClick={() => setError('')} className="error-close">&times;</button>
          </div>
        )}

        {/* Cabecera del perfil */}
        <PageHeader
          icon={Trophy}
          color="yellow"
          kicker={t('common:pageKicker.profile')}
          title={profile.username}
          subtitle={t('profile:rating', { rating: profile.rating, peak: Math.max(profile.ratingPeak ?? 0, profile.rating) })}
          visual={<div className="profile-avatar ph-avatar" aria-hidden="true">{getInitial(profile.username)}</div>}
        />

        {/* Estadísticas principales */}
        <div className="profile-stats-grid">
          <StatCard icon={<GameController size={24} weight="fill" />} label={t('profile:gamesPlayed')} value={profile.gamesPlayed} />
          <StatCard icon={<Trophy size={24} weight="fill" />} label={t('profile:wins')} value={profile.gamesWon} color="var(--color-card-green)" />
          <StatCard icon={<Skull size={24} weight="fill" />} label={t('profile:losses')} value={profile.gamesLost} color="var(--color-card-red)" />
          <StatCard icon={<Handshake size={24} weight="fill" />} label={t('profile:draws')} value={profile.gamesDrawn} color="var(--color-card-blue)" />
        </div>

        {/* Tasa de victoria */}
        <div className="profile-winrate">
          <div className="winrate-bar">
            <div
              className="winrate-fill"
              style={{ width: `${profile.winRate}%` }}
            />
          </div>
          <p className="winrate-text">{profile.winRate.toFixed(1)}% {t('profile:winRate')}</p>
        </div>

        {/* Racha y récords */}
        <div className="profile-streaks">
          <div className="streak-card">
            <div className="streak-icon"><Fire size={24} weight="fill" /></div>
            <div className="streak-value">{profile.currentStreak}</div>
            <div className="streak-label">{t('profile:currentStreak')}</div>
          </div>
          <div className="streak-card">
            <div className="streak-icon"><Star size={24} weight="fill" /></div>
            <div className="streak-value">{profile.bestStreak}</div>
            <div className="streak-label">{t('profile:bestStreak')}</div>
          </div>
          <div className={`streak-card streak-card--days ${profile.dayStreak > 0 && profile.playedToday ? 'is-active' : ''}`}>
            <div className="streak-icon"><CalendarCheck size={24} weight="fill" /></div>
            <div className="streak-value">{profile.dayStreak ?? 0}</div>
            <div className="streak-label">{t('profile:dayStreak')}</div>
          </div>
          <div className="streak-card streak-card--days">
            <div className="streak-icon"><CalendarStar size={24} weight="fill" /></div>
            <div className="streak-value">{profile.bestDayStreak ?? 0}</div>
            <div className="streak-label">{t('profile:bestDayStreak')}</div>
          </div>
        </div>
        {profile.dayStreak > 0 && !profile.playedToday && (
          <p className="day-streak-warning" role="status">
            <WarningCircle size={18} weight="fill" /> {t('profile:dayStreakWarning', { count: profile.dayStreak })}
          </p>
        )}

        {/* Detalles adicionales */}
        <div className="profile-details">
          <h2>{t('profile:details')}</h2>
          <div className="profile-details-list">
            <div className="detail-row">
              <span className="detail-label">{t('profile:memberSince')}</span>
              <span className="detail-value">{profile.createdAt ? new Date(profile.createdAt).toLocaleDateString() : '—'}</span>
            </div>
            <div className="detail-row">
              <span className="detail-label">{t('profile:mostUsedPiece')}</span>
              <span className="detail-value">{profile.favoritePiece}</span>
            </div>
          </div>
        </div>

        <button onClick={() => { soundManager.play('button-click'); navigate('/dashboard'); }} className="profile-cta-btn">
          {t('profile:playGame')}
        </button>
      </div>
    </div>
  );
};
