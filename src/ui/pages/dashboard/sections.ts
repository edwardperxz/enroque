import type { Icon } from '@phosphor-icons/react';
import {
  GlobeSimple, GameController, LinkSimple, Robot, User, Trophy, Scroll,
  Users, Medal, Crown, BookOpen, Gear,
} from '@phosphor-icons/react';

/** Colores de carta de la marca (brand/tokens.css). */
export type SectionColor = 'red' | 'blue' | 'green' | 'yellow' | 'wild';

/** Símbolo de carta que decora cada sección. */
export type SectionGlyph = 'number' | 'reverse' | 'skip' | 'draw-two' | 'wild';

export type SectionId =
  | 'unranked' | 'ranked' | 'create' | 'join' | 'ai'
  | 'profile' | 'rankings' | 'history' | 'friends'
  | 'tournaments' | 'achievements' | 'rules' | 'settings';

export interface DashboardSection {
  id: SectionId;
  /** Ruta destino. `join` no navega directamente: muestra el formulario. */
  route: string | null;
  group: 'play' | 'explore';
  color: SectionColor;
  glyph: SectionGlyph;
  /** Número mostrado en las cartas tipo `number`. */
  value?: number;
  icon: Icon;
  /** Casilla del tablero (variante B): columna 0-7, fila 0-7. */
  square: [number, number];
  hasCta?: boolean;
  hasHint?: boolean;
}

export const SECTIONS: DashboardSection[] = [
  // Cada modo entra directo a la búsqueda (MatchmakingPage arranca con ?mode=).
  { id: 'unranked', route: '/matchmaking?mode=unranked', group: 'play', color: 'red', glyph: 'draw-two', icon: GlobeSimple, square: [2, 5], hasCta: true, hasHint: true },
  { id: 'ranked', route: '/matchmaking?mode=ranked', group: 'play', color: 'yellow', glyph: 'draw-two', icon: Trophy, square: [4, 6], hasCta: true, hasHint: true },
  { id: 'create', route: '/rooms/create', group: 'play', color: 'blue', glyph: 'reverse', icon: GameController, square: [5, 5], hasCta: true },
  { id: 'join', route: null, group: 'play', color: 'green', glyph: 'skip', icon: LinkSimple, square: [1, 3], hasCta: true },
  { id: 'ai', route: '/play-ai', group: 'play', color: 'wild', glyph: 'wild', icon: Robot, square: [6, 3], hasCta: true, hasHint: true },
  { id: 'profile', route: '/profile', group: 'explore', color: 'yellow', glyph: 'number', value: 1, icon: User, square: [0, 7] },
  { id: 'rankings', route: '/rankings', group: 'explore', color: 'red', glyph: 'number', value: 2, icon: Trophy, square: [3, 7] },
  { id: 'history', route: '/history', group: 'explore', color: 'blue', glyph: 'number', value: 3, icon: Scroll, square: [7, 6] },
  { id: 'friends', route: '/friends', group: 'explore', color: 'green', glyph: 'number', value: 4, icon: Users, square: [4, 2] },
  { id: 'tournaments', route: '/tournaments', group: 'explore', color: 'yellow', glyph: 'number', value: 5, icon: Crown, square: [0, 0] },
  { id: 'achievements', route: '/achievements', group: 'explore', color: 'red', glyph: 'number', value: 6, icon: Medal, square: [2, 1] },
  { id: 'rules', route: '/rules', group: 'explore', color: 'blue', glyph: 'number', value: 7, icon: BookOpen, square: [5, 0] },
  { id: 'settings', route: '/settings', group: 'explore', color: 'green', glyph: 'number', value: 8, icon: Gear, square: [7, 1] },
];

/** Hex de cada color (sincronizado con brand/tokens.css) para uso en WebGL. */
export const CARD_HEX: Record<SectionColor, string> = {
  red: '#E6262C',
  blue: '#0376B7',
  green: '#04946A',
  yellow: '#FED906',
  wild: '#845EF7',
};

export const BRAND_HEX = {
  cream: '#FCEDD6',
  creamDark: '#E7D5B4',
  night: '#1E1B33',
  panel: '#30304A',
  raised: '#34344E',
  outline: '#1B1830',
  boardLight: '#FCEDD6',
  boardDark: '#5B54A6',
  yellow: '#FED906',
};

/** Casilla inicial del caballo en el tablero (variante B). */
export const KNIGHT_HOME: [number, number] = [4, 4];
