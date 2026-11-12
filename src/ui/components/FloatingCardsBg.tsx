import React from 'react';

/** Fondo decorativo de cartas flotando (estilos .dsh-bg en styles/brand3d.css). */
export const FloatingCardsBg: React.FC = () => (
  <div className="dsh-bg" aria-hidden="true">
    <span className="dsh-bg-card dsh-c-red" />
    <span className="dsh-bg-card dsh-c-blue" />
    <span className="dsh-bg-card dsh-c-yellow" />
    <span className="dsh-bg-card dsh-c-green" />
  </div>
);

export default FloatingCardsBg;
