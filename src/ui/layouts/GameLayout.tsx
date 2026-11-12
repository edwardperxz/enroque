import React, { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { FloatingCardsBg } from '../components/FloatingCardsBg';

/**
 * Layout para páginas de juego
 * Fullscreen sin header/footer para máxima inmersión.
 * La partida es una pantalla fija: se bloquea el scroll del documento
 * (incluido el "rebote" y el pull-to-refresh en móvil) mientras está montada.
 * El cambio de idioma vive en el header (escritorio) y en el menú (móvil).
 */
export const GameLayout: React.FC = () => {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add('gp-locked');
    return () => root.classList.remove('gp-locked');
  }, []);

  return (
    <div className="game-layout">
      <FloatingCardsBg />
      <Outlet />
    </div>
  );
};
