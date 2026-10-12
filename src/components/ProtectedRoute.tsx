import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useTranslation } from 'react-i18next';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children }) => {
  const { isAuthenticated, loading } = useAuth();
  const { t } = useTranslation(['common']);
  const location = useLocation();

  if (loading) {
    return (
      <div className="auth-loading">
        <div className="auth-spinner" />
        <p>{t('common:loading')}</p>
      </div>
    );
  }

  if (!isAuthenticated) {
    // Redirigir a login pero guardar la ubicación a la que intentaba ir
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
};
