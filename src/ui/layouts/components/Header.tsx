import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell } from '@phosphor-icons/react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../../contexts/AuthContext';
import socketService from '../../../services/socketService';
import api from '../../../services/api';
import NotificationBadge from '../../components/NotificationBadge';
import { NotificationCenter } from '../../components/NotificationCenter';

export const Header: React.FC = () => {
  const { t } = useTranslation();
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [unreadNotifs, setUnreadNotifs] = useState(0);
  const notifRef = useRef<HTMLDivElement>(null);

  // Load unread notification count
  useEffect(() => {
    if (!isAuthenticated) return;

    const fetchUnreadCount = async () => {
      try {
        const response = await api.get('/notifications');
        if (response.status === 200) {
          const data = response.data;
          setUnreadNotifs(data.unreadCount);
        }
      } catch (error) {
        console.error('Error fetching notification count:', error);
      }
    };

    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 60000);

    // Listen for new notifications
    const handleNewNotif = () => {
      setUnreadNotifs(prev => prev + 1);
    };
    socketService.on('notification:new', handleNewNotif);

    return () => {
      clearInterval(interval);
      socketService.off('notification:new', handleNewNotif);
    };
  }, [isAuthenticated]);

  // Close notification center when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(event.target as Node)) {
        setNotifOpen(false);
      }
    };

    if (notifOpen) {
      document.addEventListener('click', handleClickOutside);
    }

    return () => {
      document.removeEventListener('click', handleClickOutside);
    };
  }, [notifOpen]);

  // Block scroll when menu is open
  useEffect(() => {
    if (menuOpen) {
      document.body.style.overflow = 'hidden';
      document.documentElement.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    }

    return () => {
      document.body.style.overflow = '';
      document.documentElement.style.overflow = '';
    };
  }, [menuOpen]);

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const handleNotifNavigate = (link: string) => {
    setNotifOpen(false);
    navigate(link);
  };

  return (
    <header className="main-header">
      <div className="header-container">
        <Link to={isAuthenticated ? "/dashboard" : "/"} className="header-logo">
          <img src="/wordmark.svg" alt="ENROQUE" className="header-wordmark" />
        </Link>

        <nav className={`header-nav ${menuOpen ? 'open' : ''}`}>
          {isAuthenticated ? (
            <>
              <Link to="/dashboard" className="nav-link" onClick={() => setMenuOpen(false)}>
                {t('common:navigation.home')}
              </Link>

              {/* Notification Bell */}
              <div className="notification-bell-wrapper" ref={notifRef}>
                <button
                  className="notification-bell"
                  onClick={(e) => {
                    e.stopPropagation();
                    setNotifOpen(!notifOpen);
                  }}
                  aria-label={t('layout:header.notifications')}
                >
                  <Bell size={20} weight="fill" />
                  <NotificationBadge count={unreadNotifs} />
                </button>
                {notifOpen && (
                  <NotificationCenter
                    onNavigate={handleNotifNavigate}
                    onClose={() => setNotifOpen(false)}
                  />
                )}
              </div>

              <div className="header-user">
                <Link to="/profile" className="user-greeting">
                  {t('layout:header.greeting', { username: user?.username })}
                </Link>
                <button onClick={handleLogout} className="btn-logout">
                  {t('layout:header.logout')}
                </button>
              </div>
            </>
          ) : (
            <>
              <Link to="/login" className="btn-secondary" onClick={() => setMenuOpen(false)}>
                {t('layout:header.login')}
              </Link>
              <Link to="/register" className="btn-primary nav-cta" onClick={() => setMenuOpen(false)}>
                {t('layout:header.register')}
              </Link>
            </>
          )}
        </nav>

        <button
          className={`hamburger ${menuOpen ? 'open' : ''}`}
          onClick={() => setMenuOpen(!menuOpen)}
          aria-label={t('layout:header.menu')}
        >
          <span />
          <span />
          <span />
        </button>
      </div>
    </header>
  );
};
