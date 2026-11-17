/**
 * GuestPlayPage — Probar ENROQUE sin cuenta (/probar).
 *
 * Arranca directamente una partida contra la IA en nivel Medio, sin registro.
 * La primera vez es el tutorial: inicio guionizado con el caballo del logo.
 * Solo existe este modo: el resto de funciones (online, análisis, historial,
 * récord...) piden cuenta. Quien ya tiene sesión va a la pantalla normal de IA.
 */

import React, { useMemo } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { pruneAIGames } from '../../services/aiGameStore';
import type { Difficulty } from '../../ai/types';
import { isTutorialDone } from './game/tutorial';

/** Nivel fijo para invitados: un reto real, pero sin la dureza de Difícil/Experto. */
export const GUEST_AI_DIFFICULTY: Difficulty = 'medium';

export const GuestPlayPage: React.FC = () => {
  const { isAuthenticated, loading } = useAuth();

  const target = useMemo(() => {
    if (loading || isAuthenticated) return null;
    const gameId = `ai-${Date.now()}`;
    // Igual que en la pantalla de IA: solo vive la partida en curso.
    pruneAIGames();
    const config = { difficulty: GUEST_AI_DIFFICULTY, playerColor: 'white', aiColor: 'black', isVSMode: true };
    try {
      localStorage.setItem('ai-game-config', JSON.stringify(config));
    } catch {
      /* sin almacenamiento: la partida funciona igual, solo no sobrevive a recargar */
    }
    // La primera vez, la partida es el tutorial guiado por el caballo.
    const tutorial = !isTutorialDone();
    return { path: `/game/${gameId}`, state: { vsAI: true, guest: true, tutorial, ...config } };
  }, [loading, isAuthenticated]);

  if (loading) return null;
  if (isAuthenticated) return <Navigate to="/play-ai" replace />;
  return <Navigate to={target!.path} state={target!.state} replace />;
};
