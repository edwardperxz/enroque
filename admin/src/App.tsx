import { useCallback, useEffect, useState } from 'react';
import { ChartBar, Database, Bell, LinkSimple, Users, ListChecks, UserGear, SignOut, List } from '@phosphor-icons/react';
import { api, onAuthProblem } from './api';
import { ToastProvider, Spinner } from './ui';
import { LoginPage } from './pages/Login';
import { ChangePasswordPage } from './pages/ChangePassword';
import { OverviewPage } from './pages/Overview';
import { UsersPage } from './pages/Users';
import { LinksPage } from './pages/Links';
import { NotificationsPage } from './pages/Notifications';
import { DatabasePage } from './pages/Database';
import { AuditPage } from './pages/Audit';
import { AccountPage } from './pages/Account';

type Me = { username: string; mustChangePassword: boolean; lastLoginAt: string | null };
type Stage = 'loading' | 'login' | 'change' | 'ready';

const NAV = [
  { id: 'resumen', label: 'Resumen', icon: ChartBar },
  { id: 'usuarios', label: 'Usuarios', icon: Users },
  { id: 'enlaces', label: 'Enlaces y clics', icon: LinkSimple },
  { id: 'notificaciones', label: 'Notificaciones', icon: Bell },
  { id: 'base-de-datos', label: 'Base de datos', icon: Database },
  { id: 'registro', label: 'Registro', icon: ListChecks },
  { id: 'cuenta', label: 'Cuenta', icon: UserGear },
] as const;
type Route = (typeof NAV)[number]['id'];

const readRoute = (): { route: Route; param?: string } => {
  const [r, param] = window.location.hash.replace(/^#\/?/, '').split('/');
  const route = (NAV.find((n) => n.id === r)?.id ?? 'resumen') as Route;
  return { route, param: param ? decodeURIComponent(param) : undefined };
};

export function navigate(route: Route, param?: string) {
  window.location.hash = `/${route}${param ? `/${encodeURIComponent(param)}` : ''}`;
}

export function App() {
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  );
}

function Shell() {
  const [stage, setStage] = useState<Stage>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [loc, setLoc] = useState(readRoute);
  const [menuOpen, setMenuOpen] = useState(false);

  const loadMe = useCallback(async () => {
    try {
      const data = await api<Me>('/auth/me');
      setMe(data);
      setStage(data.mustChangePassword ? 'change' : 'ready');
    } catch {
      setMe(null);
      setStage('login');
    }
  }, []);

  useEffect(() => {
    loadMe();
    onAuthProblem((code) => setStage(code === 'UNAUTHENTICATED' ? 'login' : 'change'));
    const onHash = () => {
      setLoc(readRoute());
      setMenuOpen(false);
    };
    window.addEventListener('hashchange', onHash);
    return () => {
      onAuthProblem(null);
      window.removeEventListener('hashchange', onHash);
    };
  }, [loadMe]);

  const logout = async () => {
    try {
      await api('/auth/logout', { method: 'POST' });
    } finally {
      setMe(null);
      setStage('login');
    }
  };

  if (stage === 'loading') return <Spinner />;
  if (stage === 'login') return <LoginPage onDone={loadMe} />;
  if (stage === 'change') return <ChangePasswordPage forced onDone={loadMe} onLogout={logout} />;

  const page = (() => {
    switch (loc.route) {
      case 'usuarios':
        return <UsersPage openId={loc.param} />;
      case 'enlaces':
        return <LinksPage />;
      case 'notificaciones':
        return <NotificationsPage />;
      case 'base-de-datos':
        return <DatabasePage model={loc.param} />;
      case 'registro':
        return <AuditPage />;
      case 'cuenta':
        return <AccountPage />;
      default:
        return <OverviewPage />;
    }
  })();

  return (
    <div className="adm">
      <aside className={`adm-side ${menuOpen ? 'open' : ''}`} onClick={(e) => e.target === e.currentTarget && setMenuOpen(false)}>
        <div className="adm-brand">
          <img src="/favicon-128.png" alt="" />
          <div>
            <b>ENROQUE</b>
            <small>Administración</small>
          </div>
        </div>
        <nav className="adm-nav" aria-label="Secciones">
          {NAV.map(({ id, label, icon: Icon }) => (
            <button key={id} aria-current={loc.route === id ? 'page' : undefined} onClick={() => navigate(id)}>
              <Icon size={18} weight={loc.route === id ? 'fill' : 'regular'} />
              {label}
            </button>
          ))}
        </nav>
        <div className="adm-side-foot">
          <div>
            Sesión: <b>{me?.username}</b>
          </div>
          <button className="btn btn-ghost btn-sm" style={{ marginTop: 8, paddingLeft: 0 }} onClick={logout}>
            <SignOut size={16} /> Cerrar sesión
          </button>
        </div>
      </aside>
      <main className="adm-main">
        <div className="adm-mobile-bar">
          <button className="btn btn-icon" onClick={() => setMenuOpen(true)} aria-label="Abrir menú">
            <List size={20} />
          </button>
          <b>ENROQUE · Admin</b>
        </div>
        {page}
      </main>
    </div>
  );
}
