import React from 'react';

interface NotificationBadgeProps {
  count: number;
  showZero?: boolean;
}

export const NotificationBadge: React.FC<NotificationBadgeProps> = ({
  count,
  showZero = false,
}) => {
  if (count === 0 && !showZero) {
    return null;
  }

  return (
    <span className="notification-badge">
      {count > 99 ? '99+' : count}
    </span>
  );
};

export default NotificationBadge;
