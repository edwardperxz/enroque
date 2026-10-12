import { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { socketService } from '../../services/socketService';
import api from '../../services/api';
import { HandWaving, Handshake, GameController, Trophy, Bell, MegaphoneSimple, ArrowRight } from '@phosphor-icons/react';

export interface Notification {
  id: string;
  type: string;
  message: string;
  link: string | null;
  read: boolean;
  createdAt: string;
}

interface NotificationCenterProps {
  onNavigate?: (link: string) => void;
  onClose?: () => void;
}

const NOTIFICATION_ICONS: Record<string, React.ElementType> = {
  friend_request: HandWaving,
  friend_accepted: Handshake,
  game_invite: GameController,
  achievement: Trophy,
};

const NOTIFICATION_FALLBACK = MegaphoneSimple;

const NOTIFICATION_COLORS: Record<string, string> = {
  friend_request: 'var(--color-card-wild)',
  friend_accepted: 'var(--color-card-green)',
  game_invite: 'var(--color-card-blue)',
  achievement: 'var(--color-card-yellow)',
};

export function NotificationCenter({ onNavigate, onClose }: NotificationCenterProps) {
  const { t } = useTranslation();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const ref = useRef<HTMLDivElement>(null);

  // Fetch notifications
  const fetchNotifications = async () => {
    try {
      const response = await api.get('/notifications');

      if (response.status === 200) {
        const data = response.data;
        setNotifications(data.notifications);
        setUnreadCount(data.unreadCount);
      }
    } catch (error) {
      console.error('Error fetching notifications:', error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, []);

  // Listen for new notifications via socket
  useEffect(() => {
    socketService.on('notification:new', (data: any) => {
      setUnreadCount(prev => prev + 1);
      // Add to local list
      setNotifications(prev => [
        {
          id: Date.now().toString(),
          type: data.type,
          message: data.message,
          link: data.link || null,
          read: false,
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
    });

    return () => {
      socketService.offAll('notification:new');
    };
  }, []);

  // Listen for game invites
  useEffect(() => {
    socketService.on('game:invite-received', (data: any) => {
      const inviteNotification: Notification = {
        id: Date.now().toString(),
        type: 'game_invite',
        message: t('friends:inviteModal.sent'),
        link: `/game/${data.roomCode}`,
        read: false,
        createdAt: new Date().toISOString(),
      };

      setUnreadCount(prev => prev + 1);
      setNotifications(prev => [inviteNotification, ...prev]);
    });

    return () => {
      socketService.offAll('game:invite-received');
    };
  }, []);

  // Mark as read
  const markAsRead = async (id: string) => {
    try {
      await api.post(`/notifications/${id}/read`);

      setNotifications(prev =>
        prev.map(n => (n.id === id ? { ...n, read: true } : n))
      );
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch (error) {
      console.error('Error marking as read:', error);
    }
  };

  // Mark all as read
  const markAllAsRead = async () => {
    try {
      await api.post('/notifications/read-all');

      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
      setUnreadCount(0);
    } catch (error) {
      console.error('Error marking all as read:', error);
    }
  };

  // Handle click on notification
  const handleNotificationClick = (notification: Notification) => {
    if (!notification.read) {
      markAsRead(notification.id);
    }

    if (notification.link) {
      onNavigate?.(notification.link);
      onClose?.();
    }
  };

  const formatTime = (dateStr: string) => {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return t('common:time.now');
    if (diffMins < 60) return t('common:time.minutesAgo', { n: diffMins });
    if (diffMins < 1440) return t('common:time.hoursAgo', { n: Math.floor(diffMins / 60) });
    return date.toLocaleDateString('es-ES');
  };

  if (loading) {
    return (
      <div className="notification-center" ref={ref}>
        <div className="notification-empty">{t('layout:notifications.loading')}</div>
      </div>
    );
  }

  return (
    <div className="notification-center" ref={ref}>
      <div className="notification-header">
        <h3>{t('layout:notifications.title')}</h3>
        {unreadCount > 0 && (
          <button className="mark-all-read" onClick={markAllAsRead}>
            {t('layout:notifications.markAllRead')}
          </button>
        )}
      </div>

      <div className="notification-list">
        {notifications.length === 0 ? (
          <div className="notification-empty">
            <div className="empty-icon">
              <Bell size={32} weight="fill" color="var(--color-text-secondary)" />
            </div>
            <p>{t('layout:notifications.empty')}</p>
          </div>
        ) : (
          notifications.map(notification => {
            const IconComp = NOTIFICATION_ICONS[notification.type] || NOTIFICATION_FALLBACK;
            return (
              <div
                key={notification.id}
                className={`notification-item ${notification.read ? 'read' : 'unread'}`}
                onClick={() => handleNotificationClick(notification)}
              >
                <div
                  className="notification-icon"
                  style={{
                    backgroundColor:
                      NOTIFICATION_COLORS[notification.type] || 'var(--color-text-secondary)',
                  }}
                >
                  <IconComp
                    size={20}
                    weight="fill"
                    color={
                      notification.type === 'achievement'
                        ? 'var(--color-text-on-yellow)'
                        : '#FFFFFF'
                    }
                  />
                </div>
                <div className="notification-content">
                  <p className="notification-message">{notification.message}</p>
                  <span className="notification-time">
                    {formatTime(notification.createdAt)}
                  </span>
                </div>
                {notification.link && (
                  <span className="notification-link-icon">
                    <ArrowRight size={16} weight="bold" />
                  </span>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default NotificationCenter;
