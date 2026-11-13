export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

type Listener = (code: 'UNAUTHENTICATED' | 'PASSWORD_CHANGE_REQUIRED') => void;
let authListener: Listener | null = null;
/** El panel se entera cuando la sesión caduca o falta cambiar la contraseña. */
export const onAuthProblem = (fn: Listener | null) => {
  authListener = fn;
};

export async function api<T = any>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown } = {},
): Promise<T> {
  const { method = 'GET', body } = options;
  const headers: Record<string, string> = { 'X-Admin-Request': '1' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`/admin-api${path}`, {
    method,
    headers,
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    // respuesta sin cuerpo
  }
  if (!res.ok) {
    const err = new ApiError(data?.error || `Error ${res.status}`, res.status, data?.code);
    if (!path.startsWith('/auth/login')) {
      if (res.status === 401) authListener?.('UNAUTHENTICATED');
      if (data?.code === 'PASSWORD_CHANGE_REQUIRED') authListener?.('PASSWORD_CHANGE_REQUIRED');
    }
    throw err;
  }
  return data as T;
}

export const qs = (params: Record<string, string | number | undefined | null>) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
};

// ---------- Formato ----------
const nf = new Intl.NumberFormat('es');
export const fmtNum = (n: number | null | undefined) => (n == null ? '—' : nf.format(n));

export const fmtDate = (v: string | Date | null | undefined, withTime = true) => {
  if (!v) return '—';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return String(v);
  return d.toLocaleString('es', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  });
};

export const fmtRel = (v: string | Date | null | undefined) => {
  if (!v) return 'nunca';
  const diff = Date.now() - new Date(v).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'ahora';
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24);
  if (d < 30) return `hace ${d} d`;
  return fmtDate(v, false);
};

export const fmtDay = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('es', { day: 'numeric', month: 'short' });
};

/** Dominio público de la web (el panel vive en un subdominio). */
export const publicOrigin = () => {
  const { protocol, hostname, port } = window.location;
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) return `${protocol}//localhost${port ? `:${port}` : ''}`;
  const parts = hostname.split('.');
  return `${protocol}//${parts.length > 2 ? parts.slice(1).join('.') : hostname}`;
};
