import React, { useEffect, useMemo } from 'react';
import { soundManager } from '../../../services/soundManager';
import { useDashboardData } from './useDashboardData';
import { readDashboardStyle, resolveDashboardStyle } from './dashboardStyle';
import { hasWebGL } from './webgl';
import { KnightHero } from './variants/KnightHero';
import { BoardTravel } from './variants/BoardTravel';
import { CardHand } from './variants/CardHand';
import './dashboard.css';

/** El estilo se elige en Ajustes; aquí solo se aplica. */
export const DashboardPage: React.FC = () => {
  const data = useDashboardData();
  const style = useMemo(() => resolveDashboardStyle(readDashboardStyle(), hasWebGL()), []);

  useEffect(() => {
    soundManager.init();
  }, []);

  return (
    <div className={`dsh-page dsh-page--${style}`}>
      {style === 'knight' && <KnightHero data={data} />}
      {style === 'board' && <BoardTravel data={data} />}
      {style === 'hand' && <CardHand data={data} />}
    </div>
  );
};
