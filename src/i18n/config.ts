/**
 * Configuración de internacionalización (i18n) para ENROQUE.
 * Idioma principal: inglés (en). Idioma secundario: español (es).
 */
import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// ── Importar traducciones en inglés ──
import enCommon from './en/common.json';
import enAuth from './en/auth.json';
import enGame from './en/game.json';
import enDashboard from './en/dashboard.json';
import enLanding from './en/landing.json';
import enLayout from './en/layout.json';
import enSettings from './en/settings.json';
import enProfile from './en/profile.json';
import enHistory from './en/history.json';
import enRankings from './en/rankings.json';
import enFriends from './en/friends.json';
import enTournaments from './en/tournaments.json';
import enAchievements from './en/achievements.json';
import enMatchmaking from './en/matchmaking.json';
import enAnalysis from './en/analysis.json';
import enSpectate from './en/spectate.json';
import enRoom from './en/room.json';
import enChat from './en/chat.json';
import enAi from './en/ai.json';
import enRules from './en/rules.json';
import enAbout from './en/about.json';

// ── Importar traducciones en español ──
import esCommon from './es/common.json';
import esAuth from './es/auth.json';
import esGame from './es/game.json';
import esDashboard from './es/dashboard.json';
import esLanding from './es/landing.json';
import esLayout from './es/layout.json';
import esSettings from './es/settings.json';
import esProfile from './es/profile.json';
import esHistory from './es/history.json';
import esRankings from './es/rankings.json';
import esFriends from './es/friends.json';
import esTournaments from './es/tournaments.json';
import esAchievements from './es/achievements.json';
import esMatchmaking from './es/matchmaking.json';
import esAnalysis from './es/analysis.json';
import esSpectate from './es/spectate.json';
import esRoom from './es/room.json';
import esChat from './es/chat.json';
import esAi from './es/ai.json';
import esRules from './es/rules.json';
import esAbout from './es/about.json';

// ── Todos los namespaces ──
const NS = [
  'common', 'auth', 'game', 'dashboard',
  'landing', 'layout', 'settings', 'profile',
  'history', 'rankings', 'friends', 'tournaments',
  'achievements', 'matchmaking', 'analysis', 'spectate',
  'room', 'chat', 'ai', 'rules', 'about',
] as const;

/** Intentar leer la preferencia de idioma guardada por el usuario. */
function getStoredLanguage(): string | undefined {
  try {
    const raw = localStorage.getItem('enroque-settings');
    if (!raw) return undefined;
    const settings = JSON.parse(raw);
    return settings?.language;
  } catch {
    return undefined;
  }
}

/** Idioma del navegador si es uno soportado (es/en); si no, undefined. */
function getBrowserLanguage(): string | undefined {
  try {
    const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const l of langs) {
      const base = l?.toLowerCase().split('-')[0];
      if (base === 'es' || base === 'en') return base;
    }
  } catch {
    // navigator no disponible (SSR/tests)
  }
  return undefined;
}

i18n.use(initReactI18next).init({
  resources: {
    en: {
      common: enCommon,
      auth: enAuth,
      game: enGame,
      dashboard: enDashboard,
      landing: enLanding,
      layout: enLayout,
      settings: enSettings,
      profile: enProfile,
      history: enHistory,
      rankings: enRankings,
      friends: enFriends,
      tournaments: enTournaments,
      achievements: enAchievements,
      matchmaking: enMatchmaking,
      analysis: enAnalysis,
      spectate: enSpectate,
      room: enRoom,
      chat: enChat,
      ai: enAi,
      rules: enRules,
      about: enAbout,
    },
    es: {
      common: esCommon,
      auth: esAuth,
      game: esGame,
      dashboard: esDashboard,
      landing: esLanding,
      layout: esLayout,
      settings: esSettings,
      profile: esProfile,
      history: esHistory,
      rankings: esRankings,
      friends: esFriends,
      tournaments: esTournaments,
      achievements: esAchievements,
      matchmaking: esMatchmaking,
      analysis: esAnalysis,
      spectate: esSpectate,
      room: esRoom,
      chat: esChat,
      ai: esAi,
      rules: esRules,
      about: esAbout,
    },
  },
  lng: getStoredLanguage() ?? getBrowserLanguage() ?? 'en', // Preferencia guardada → navegador → inglés
  fallbackLng: 'en',
  defaultNS: 'common',
  ns: NS,
  interpolation: {
    escapeValue: false, // React ya escapa valores
  },
  debug: import.meta.env.DEV,
});

// Actualizar el atributo `lang` del <html> al cambiar de idioma.
i18n.on('languageChanged', (lng) => {
  document.documentElement.lang = lng;
});
document.documentElement.lang = i18n.language;

export default i18n;
