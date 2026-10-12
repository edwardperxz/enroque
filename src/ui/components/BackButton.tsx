import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../contexts/AuthContext';
import { soundManager } from '../../services/soundManager';
import { CaretLeft } from '@phosphor-icons/react';

interface BackButtonProps {
  /** Custom destination. If not provided, goes to /dashboard if authenticated, / if not */
  to?: string;
  /** Custom label. If not provided, uses i18n translation */
  label?: string;
  /** Additional CSS class */
  className?: string;
}

/**
 * Reusable back button with authentication-aware navigation
 * - Authenticated users: navigates to /dashboard by default
 * - Unauthenticated users: navigates to / (landing) by default
 * - Can be overridden with custom `to` prop
 */
export const BackButton: React.FC<BackButtonProps> = ({ to, label, className = '' }) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const auth = useAuth();
  const isAuthenticated = auth?.isAuthenticated ?? false;

  const handleClick = () => {
    soundManager.play('button-click');
    const destination = to || (isAuthenticated ? '/dashboard' : '/');
    navigate(destination);
  };

  const buttonText = label || t('common:back');

  return (
    <button onClick={handleClick} className={`back-btn ${className}`}>
      <CaretLeft size={20} weight="bold" />
      <span>{buttonText}</span>
    </button>
  );
};

export default BackButton;
