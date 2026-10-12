import React from 'react';
import { Outlet } from 'react-router-dom';
import { LanguageToggle } from '../components/LanguageToggle';

/**
 * Layout para páginas de juego
 * Fullscreen sin header/footer para máxima inmersión
 */
export const GameLayout: React.FC = () => {
  return (
    <div className="game-layout">
      <Outlet />
      <LanguageToggle />
    </div>
  );
};
