import React from 'react';
import { Outlet } from 'react-router-dom';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { FloatingCardsBg } from '../components/FloatingCardsBg';

/**
 * Layout principal para la mayoría de las páginas
 * Incluye Header y Footer
 */
export const MainLayout: React.FC = () => {
  return (
    <div className="app-layout">
      <FloatingCardsBg />
      <Header />
      <main className="main-content">
        <Outlet />
      </main>
      <Footer />
    </div>
  );
};
