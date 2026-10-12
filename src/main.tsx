import React from 'react';
import ReactDOM from 'react-dom/client';
import { Router } from './router';
import { AuthProvider } from './contexts/AuthContext';
import './i18n/config';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AuthProvider>
      <Router />
    </AuthProvider>
  </React.StrictMode>
);
