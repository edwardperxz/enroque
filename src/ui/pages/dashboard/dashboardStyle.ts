/**
 * Preferencia de estilo del dashboard.
 * Se guarda dentro de `enroque-settings` (igual que el resto de ajustes)
 * y SOLO se modifica desde la página de Ajustes; el dashboard únicamente la lee.
 */
export type DashboardStyle = 'knight' | 'board' | 'hand';

export const DASHBOARD_STYLES: DashboardStyle[] = ['knight', 'board', 'hand'];

/** Estilos que necesitan WebGL. */
export const STYLE_NEEDS_WEBGL: Record<DashboardStyle, boolean> = {
  knight: true,
  board: true,
  hand: false,
};

const SETTINGS_KEY = 'enroque-settings';

export const isDashboardStyle = (v: unknown): v is DashboardStyle =>
  v === 'knight' || v === 'board' || v === 'hand';

/** Lee la preferencia guardada (null si el usuario nunca eligió). */
export const readDashboardStyle = (): DashboardStyle | null => {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { dashboardStyle?: unknown };
    return isDashboardStyle(parsed.dashboardStyle) ? parsed.dashboardStyle : null;
  } catch {
    return null;
  }
};

const prefersReducedMotion = (): boolean => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
};

/**
 * Estilo efectivo: la preferencia guardada si el dispositivo la soporta;
 * si no hay preferencia, Caballo 3D (o Mano de cartas sin WebGL / con movimiento reducido).
 */
export const resolveDashboardStyle = (stored: DashboardStyle | null, webgl: boolean): DashboardStyle => {
  if (stored && (!STYLE_NEEDS_WEBGL[stored] || webgl)) return stored;
  if (stored && !webgl) return 'hand';
  return webgl && !prefersReducedMotion() ? 'knight' : 'hand';
};
