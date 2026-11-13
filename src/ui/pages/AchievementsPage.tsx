import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { soundManager } from '../../services/soundManager';
import api from '../../services/api';
import { Target, TrendUp, Fire, Star, Check, Trophy, LockKey, CalendarCheck } from '@phosphor-icons/react';
import { PageHeader } from '../components/PageHeader';
import BackButton from '../components/BackButton';
import { AchievementMedal, achievementArt } from '../components/AchievementMedal';
import './achievements.css';

interface Achievement {
  id: string;
  key: string;
  name: string;
  description: string;
  icon: string;
  category: string;
  threshold: number;
  progress: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

interface AchievementsResponse {
  achievements: Achievement[];
  unlockedCount: number;
  totalCount: number;
}

const CATEGORY_ICONS: Record<string, React.ElementType> = {
  combat: Target,
  rating: TrendUp,
  streak: Fire,
  daily: CalendarCheck,
  special: Star,
};

/** Claves i18n de categoría (achievements:categories.*) */
const CATEGORY_KEYS: Record<string, string> = {
  combat: 'combat',
  rating: 'rating',
  streak: 'streaks',
  daily: 'daily',
  special: 'special',
};

const AchievementCard: React.FC<{ achievement: Achievement }> = ({ achievement }) => {
  const { t, i18n } = useTranslation();
  const percent = Math.min(100, Math.round((achievement.progress / achievement.threshold) * 100));

  const { color } = achievementArt(achievement.key, achievement.category);

  // Medallón como las insignias de la portada (sin emojis)
  return (
    <div className={`achievement-card ach-badge dsh-c-${color} ${achievement.unlocked ? 'achievement-unlocked' : 'is-locked'}`}>
      <AchievementMedal achievementKey={achievement.key} category={achievement.category} unlocked={achievement.unlocked} />
      <div className="achievement-info">
        <h4 className="achievement-name">{t(`achievements:items.${achievement.key}.name`, { defaultValue: achievement.name })}</h4>
        <p className="achievement-desc">{t(`achievements:items.${achievement.key}.desc`, { defaultValue: achievement.description })}</p>
        {!achievement.unlocked && (
          <div className="achievement-progress-bar">
            <div
              className="achievement-progress-fill"
              style={{ width: `${percent}%` }}
            />
            <span className="achievement-progress-text">{achievement.progress}/{achievement.threshold}</span>
          </div>
        )}
        {achievement.unlocked && achievement.unlockedAt && (
          <span className="achievement-unlocked-date">
            {t('achievements:unlockedOn', { date: new Date(achievement.unlockedAt).toLocaleDateString(i18n.language) })}
          </span>
        )}
      </div>
    </div>
  );
};

export const AchievementsPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [data, setData] = useState<AchievementsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'all' | 'unlocked' | 'pending'>('all');

  useEffect(() => {
    soundManager.init();
    loadAchievements();
  }, []);

  const loadAchievements = async () => {
    try {
      setLoading(true);
      const res = await api.get('/achievements/me/achievements');
      setData(res.data);
    } catch (err: any) {
      setError(t('achievements:error'));
    } finally {
      setLoading(false);
    }
  };

  const filtered = data?.achievements.filter(a => {
    if (filter === 'unlocked') return a.unlocked;
    if (filter === 'pending') return !a.unlocked;
    return true;
  }) || [];

  // Group by category
  const grouped = filtered.reduce<Record<string, Achievement[]>>((acc, a) => {
    if (!acc[a.category]) acc[a.category] = [];
    acc[a.category].push(a);
    return acc;
  }, {});

  return (
    <div className="achievements-page">
      <div className="achievements-container">
        <BackButton to="/dashboard" />

        {error && (
          <div className="dashboard-error" role="alert">
            <span>{error}</span>
            <button onClick={() => setError('')} className="error-close">&times;</button>
          </div>
        )}

        <div className="achievements-header">
          <PageHeader
            icon={Trophy}
            color="yellow"
            kicker={t('common:pageKicker.achievements')}
            title={t('achievements:title')}
            subtitle={`${data?.unlockedCount ?? 0} / ${data?.totalCount ?? 0} ${t('achievements:unlocked')}`}
          />
          <div className="achievements-progress">
            <div
              className="achievements-progress-fill"
              style={{ width: `${data && data.totalCount > 0 ? Math.round((data.unlockedCount / data.totalCount) * 100) : 0}%` }}
            />
          </div>
        </div>

        {/* Filters */}
        <div className="achievements-filters">
          <button
            className={`filter-btn ${filter === 'all' ? 'filter-active' : ''}`}
            onClick={() => setFilter('all')}
          >
            {t('achievements:filters.all')}
          </button>
          <button
            className={`filter-btn ${filter === 'unlocked' ? 'filter-active' : ''}`}
            onClick={() => setFilter('unlocked')}
          >
            <Check size={16} weight="bold" /> {t('achievements:filters.unlocked')}
          </button>
          <button
            className={`filter-btn ${filter === 'pending' ? 'filter-active' : ''}`}
            onClick={() => setFilter('pending')}
          >
            <LockKey size={16} weight="bold" /> {t('achievements:filters.pending')}
          </button>
        </div>

        {loading ? (
          <div className="loading-state">{t('achievements:loading')}</div>
        ) : (
          <div className="achievements-grid">
            {Object.entries(grouped).map(([category, achievements]) => {
              const IconComp = CATEGORY_ICONS[category];
              return (
                <div key={category} className="achievement-category">
                  <h3 className="achievement-category-title">
                    {IconComp && <IconComp size={18} weight="fill" style={{ marginRight: '6px', verticalAlign: 'middle' }} />}
                    {CATEGORY_KEYS[category] ? t(`achievements:categories.${CATEGORY_KEYS[category]}`) : category}
                  </h3>
                  <div className="achievement-cards">
                    {achievements.map(a => (
                      <AchievementCard key={a.id} achievement={a} />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <button
          className="achievements-cta-btn"
          onClick={() => { soundManager.play('button-click'); navigate('/dashboard'); }}
        >
          {t('achievements:empty')}
        </button>
      </div>
    </div>
  );
};
