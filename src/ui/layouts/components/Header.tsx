import React, { useState, useEffect, useRef } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  Bell, SignOut, House, User, Trophy, Users, Crown, Gear, X, List,
} from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../contexts/AuthContext';
import socketService from '../../../services/socketService';
import api from '../../../services/api';
import NotificationBadge from '../../components/NotificationBadge';
import { LanguageToggle } from '../../components/LanguageToggle';
import { NotificationCenter } from '../../components/NotificationCenter';

/** Enlaces de navegación principales (escritorio: los 3 primeros; menú móvil: todos). */
const NAV_LINKS = [
  { to: '/dashboard', key: 'home', icon: House, desktop: true },
  { to: '/rankings', key: 'rankings', icon: Trophy, desktop: true },
  { to: '/friends', key: 'friends', icon: Users, desktop: true },
  { to: '/profile', key: 'profile', icon: User, desktop: false },
  { to: '/tournaments', key: 'tournaments', icon: Crown, desktop: false },
  { to: '/settings', key: 'settings', icon: Gear, desktop: false },
] as const;

export const Header: React.FC = () => {
  const { t } = useTranslation();
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const notifRef = useRef<HTMLDivElement>(null);
  const initial = (user?.username?.[0] ?? '?').toUpperCase();

  // Contador de notificaciones sin leer
  useEffect(() => {
    if (!isAuthenticated) return;

    const fetchUnreadCount = async () => {
      try {
        const response = await api.get('/notifications');
        if (response.status === 200) setUnreadNotifs(response.data.unreadCount);
      } catch (error) {
        console.error('Error fetching notification count:', error);
      }
    };

    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 60000);
    const handleNewNotif = () => setUnreadNotifs((prev) => prev + 1);
    socketService.on('notification:new', handleNewNotif);

    return () => {
      clearInterval(interval);
      socketService.off('notification:new', handleNewNotif);
    };
  }, [isAuthenticated]);

  // Cerrar notificaciones al hacer clic fuera
  useEffect(() => {
    if (!notifOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) setNotifOpen(false);
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [notifOpen]);

  // El menú móvil se cierra al cambiar de ruta
  useEffect(() => {
    setMenuOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  // Menú abierto: bloquea el scroll del fondo y se cierra con Escape
  useEffect(() => {
    if (!menuOpen) return;
    const html = document.documentElement;
    const body = document.body;
    // El que hace scroll es <html> (body usa overflow-x: clip), así que se bloquea SOLO ahí:
    // poner overflow:hidden también en <body> lo convertiría en contenedor de scroll y el
    // header sticky dejaría de verse. Se compensa la barra de scroll para que nada salte de lado.
    const scrollbar = window.innerWidth - html.clientWidth;
    const prev = { html: html.style.overflow, pad: body.style.paddingRight };
    html.style.overflow = 'hidden';
    if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;

    // iOS puede ignorar overflow:hidden: se impide el arrastre táctil fuera del panel
    // (dentro del panel se permite, por si su contenido es más alto que la pantalla).
    const onTouchMove = (e: TouchEvent) => {
      if (!(e.target as Element | null)?.closest?.('.sh-drawer')) e.preventDefault();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('keydown', onKey);
    return () => {
      html.style.overflow = prev.html;
      body.style.paddingRight = prev.pad;
      document.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/');
  };

  const handleNotifNavigate = (link: string) => {
    setNotifOpen(false);
    navigate(link);
  };

  return (
    <>
    <header className="sh">
      <div className="sh-bar">
        <Link to={isAuthenticated ? '/dashboard' : '/'} className="sh-logo" aria-label="ENROQUE">
          <img src="/logo-mark.svg" alt="" className="sh-logo-mark" />
          <img src="/wordmark-tight.svg" alt="ENROQUE" className="sh-logo-word" />
        </Link>

        {isAuthenticated ? (
          <>
            {/* Enlaces de escritorio */}
            <nav className="sh-nav" aria-label={t('layout:header.menu')}>
              {NAV_LINKS.filter((l) => l.desktop).map(({ to, key, icon: Icon }) => (
                <NavLink key={to} to={to} className={({ isActive }) => `sh-link ${isActive ? 'is-active' : ''}`}>
                  <Icon size={18} weight="fill" /> <span>{t(`common:navigation.${key}`)}</span>
                </NavLink>
              ))}
            </nav>

            <div className="sh-actions">
              {/* Idioma: en la barra, nunca flotando sobre el contenido */}
              <LanguageToggle />

              {/* Campana: visible en todos los tamaños */}
              <div className="sh-notif" ref={notifRef}>
                <button
                  type="button"
                  className="sh-icon-btn"
                  onClick={(e) => { e.stopPropagation(); setNotifOpen(!notifOpen); }}
                  aria-label={t('layout:header.notifications')}
                  aria-expanded={notifOpen}
                >
                  <Bell size={20} weight="fill" />
                  <NotificationBadge count={unreadNotifs} />
                </button>
                {notifOpen && (
                  <NotificationCenter onNavigate={handleNotifNavigate} onClose={() => setNotifOpen(false)} />
                )}
              </div>

              {/* Usuario (solo escritorio) */}
              <Link to="/profile" className="sh-user" title={user?.username}>
                <span className="sh-avatar" aria-hidden="true">{initial}</span>
                <span className="sh-user-name">{user?.username}</span>
              </Link>
              <button type="button" onClick={handleLogout} className="sh-icon-btn sh-logout" aria-label={t('layout:header.logout')} title={t('layout:header.logout')}>
                <SignOut size={20} weight="bold" />
              </button>

              {/* Hamburguesa (móvil/tablet) */}
              <button
                type="button"
                className="sh-icon-btn sh-burger"
                onClick={() => setMenuOpen((o) => !o)}
                aria-label={t('layout:header.menu')}
                aria-expanded={menuOpen}
                aria-controls="sh-drawer"
              >
                {menuOpen ? <X size={22} weight="bold" /> : <List size={22} weight="bold" />}
              </button>
            </div>
          </>
        ) : (
          <div className="sh-actions">
            <LanguageToggle />
            <Link to="/login" className="sh-btn sh-btn--ghost">{t('layout:header.login')}</Link>
            <Link to="/register" className="sh-btn sh-btn--primary">{t('layout:header.register')}</Link>
          </div>
        )}
      </div>

    </header>

      {/* Menú lateral móvil: fuera del <header> porque su backdrop-filter haría que
          position: fixed se calcule respecto al header (el panel quedaba recortado). */}
      {isAuthenticated && (
        <>
          <div className={`sh-backdrop ${menuOpen ? 'is-open' : ''}`} onClick={() => setMenuOpen(false)} aria-hidden="true" />
          <aside id="sh-drawer" className={`sh-drawer ${menuOpen ? 'is-open' : ''}`} aria-hidden={!menuOpen} {...(menuOpen ? {} : { inert: '' })}>
            <Link to="/profile" className="sh-drawer-user">
              <span className="sh-avatar sh-avatar--lg" aria-hidden="true">{initial}</span>
              <span className="sh-drawer-user-text">
                <span className="sh-drawer-greeting">{t('layout:header.greeting', { username: user?.username })}</span>
                <span className="sh-drawer-rating">{t('dashboard:stats.rating')}: {user?.rating ?? 300}</span>
              </span>
            </Link>
            <nav className="sh-drawer-nav" aria-label={t('layout:header.menu')}>
              {NAV_LINKS.map(({ to, key, icon: Icon }, i) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) => `sh-drawer-link ${isActive ? 'is-active' : ''}`}
                  style={{ '--i': i } as React.CSSProperties}
                >
                  <Icon size={20} weight="fill" /> {t(`common:navigation.${key}`)}
                </NavLink>
              ))}
            </nav>
            <button type="button" onClick={handleLogout} className="sh-btn sh-btn--danger sh-drawer-logout">
              <SignOut size={18} weight="bold" /> {t('layout:header.logout')}
            </button>
          </aside>
        </>
      )}
    </>
  );
};
