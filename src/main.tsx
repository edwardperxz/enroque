import React from 'react';
import ReactDOM from 'react-dom/client';
import { Router } from './router';
import { AuthProvider } from './contexts/AuthContext';
import './i18n/config';
import './index.css';
import './ui/styles/brand3d.css';
import './ui/styles/theme3d.css';
import './ui/styles/layout3d.css';
import './ui/styles/responsive.css';
import './ui/styles/auth.css';
import './ui/styles/info-pages.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthProvider>
      <Router />
    </AuthProvider>
  </React.StrictMode>
);
