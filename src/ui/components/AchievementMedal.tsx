import React from 'react';
import {
  GameController,
  Trophy,
  Fire,
  Star,
  Crown,
  Barbell,
  Sparkle,
  TrendUp,
  Target,
  Brain,
  Sword,
  Diamond,
  Handshake,
  UsersThree,
  Medal,
  Check,
  LockKey,
  CalendarCheck,
  CalendarStar,
  Plant,
  Mountains,
  Rocket,
} from '@phosphor-icons/react';

type MedalColor = 'yellow' | 'red' | 'blue' | 'green' | 'wild';

/**
 * Icono y color de cada logro (los mismos medallones que las insignias de la
 * portada, sin emojis). El servidor guarda un emoji en `icon` que ya no se usa.
 */
const ACHIEVEMENT_ART: Record<string, { icon: React.ElementType; color: MedalColor }> = {
  first_game: { icon: GameController, color: 'blue' },
  first_win: { icon: Trophy, color: 'yellow' },
  five_wins: { icon: Fire, color: 'red' },
  ten_wins: { icon: Star, color: 'yellow' },
  twenty_five_wins: { icon: Crown, color: 'wild' },
  fifty_games: { icon: Barbell, color: 'green' },
  hundred_games: { icon: Sparkle, color: 'wild' },
  rating_1300: { icon: TrendUp, color: 'green' },
  rating_1500: { icon: Target, color: 'blue' },
  rating_1800: { icon: Brain, color: 'wild' },
  king_hunter: { icon: Sword, color: 'red' },
  perfect_game: { icon: Diamond, color: 'blue' },
  first_friend: { icon: Handshake, color: 'green' },
  five_friends: { icon: UsersThree, color: 'blue' },
  daily_3: { icon: Plant, color: 'green' },
  daily_7: { icon: CalendarCheck, color: 'blue' },
  daily_14: { icon: CalendarStar, color: 'yellow' },
  daily_30: { icon: Mountains, color: 'red' },
  daily_100: { icon: Rocket, color: 'wild' },
};

/** Para logros nuevos que aún no estén en la tabla: según su categoría. */
const CATEGORY_ART: Record<string, { icon: React.ElementType; color: MedalColor }> = {
  combat: { icon: Target, color: 'red' },
  rating: { icon: TrendUp, color: 'green' },
  streak: { icon: Fire, color: 'red' },
  daily: { icon: CalendarCheck, color: 'green' },
  special: { icon: Star, color: 'wild' },
};

export const achievementArt = (key: string, category?: string) =>
  ACHIEVEMENT_ART[key] ?? (category ? CATEGORY_ART[category] : undefined) ?? { icon: Medal, color: 'yellow' as MedalColor };

/** Medallón de un logro: bloqueado se ve apagado con candado; conseguido, con su check. */
export const AchievementMedal: React.FC<{ achievementKey: string; category?: string; unlocked: boolean; size?: number }> = ({
  achievementKey,
  category,
  unlocked,
  size = 34,
}) => {
  const { icon: Icon } = achievementArt(achievementKey, category);
  return (
    <span className="ach-medal" aria-hidden="true">
      <span className="ach-medal-face">
        <Icon size={size} weight="fill" />
      </span>
      <span className={`ach-medal-state ${unlocked ? 'is-unlocked' : 'is-locked'}`}>
        {unlocked ? <Check size={14} weight="bold" /> : <LockKey size={14} weight="fill" />}
      </span>
    </span>
  );
};

export default AchievementMedal;
