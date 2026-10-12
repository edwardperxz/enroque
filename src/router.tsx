import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

// Layouts
import { MainLayout } from './ui/layouts/MainLayout';
import { AuthLayout } from './ui/layouts/AuthLayout';
import { GameLayout } from './ui/layouts/GameLayout';

// Páginas
import { LandingPage } from './ui/pages/LandingPage';
import { LoginPage } from './ui/pages/LoginPage';
import { RegisterPage } from './ui/pages/RegisterPage';
import { DashboardPage } from './ui/pages/DashboardPage';
import { GamePage } from './ui/pages/GamePage';
import { RulesPage } from './ui/pages/RulesPage';
import { ProfilePage } from './ui/pages/ProfilePage';
import { RankingsPage } from './ui/pages/RankingsPage';
import { HistoryPage } from './ui/pages/HistoryPage';
import { FriendsPage } from './ui/pages/FriendsPage';
import { SettingsPage } from './ui/pages/SettingsPage';
import { AboutPage } from './ui/pages/AboutPage';
import { PlayAIPage } from './ui/pages/PlayAIPage';
import { CreateRoomPage } from './ui/pages/CreateRoomPage';
import { WaitingRoomPage } from './ui/pages/WaitingRoomPage';
import { MatchmakingPage } from './ui/pages/MatchmakingPage';
import { PostGameAnalysis } from './ui/pages/PostGameAnalysisPage';
import { AchievementsPage } from './ui/pages/AchievementsPage';
import { SpectatePage } from './ui/pages/SpectatePage';
import { TournamentsPage } from './ui/pages/TournamentsPage';
import { TournamentBracketPage } from './ui/pages/TournamentBracketPage';

// Componentes
import { ProtectedRoute } from './components/ProtectedRoute';
import { ScrollToTop } from './components/ScrollToTop';

export const Router: React.FC = () => {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Routes>
        {/* Ruta raíz - Landing Page (pública) */}
        <Route path="/" element={<LandingPage />} />

        {/* Rutas de autenticación (AuthLayout) */}
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
        </Route>

        {/* Rutas principales con layout (MainLayout) */}
        <Route element={<MainLayout />}>
          {/* Rutas protegidas */}
          <Route path="/dashboard" element={
            <ProtectedRoute>
              <DashboardPage />
            </ProtectedRoute>
          } />
          <Route path="/rooms/create" element={
            <ProtectedRoute>
              <CreateRoomPage />
            </ProtectedRoute>
          } />
          <Route path="/rooms/:code/waiting" element={
            <ProtectedRoute>
              <WaitingRoomPage />
            </ProtectedRoute>
          } />
          <Route path="/profile" element={
            <ProtectedRoute>
              <ProfilePage />
            </ProtectedRoute>
          } />
          <Route path="/history" element={
            <ProtectedRoute>
              <HistoryPage />
            </ProtectedRoute>
          } />
          <Route path="/friends" element={
            <ProtectedRoute>
              <FriendsPage />
            </ProtectedRoute>
          } />
          <Route path="/play-ai" element={
            <ProtectedRoute>
              <PlayAIPage />
            </ProtectedRoute>
          } />
          <Route path="/matchmaking" element={
            <ProtectedRoute>
              <MatchmakingPage />
            </ProtectedRoute>
          } />
          <Route path="/analysis/:id" element={<PostGameAnalysis />} />
          <Route path="/achievements" element={
            <ProtectedRoute>
              <AchievementsPage />
            </ProtectedRoute>
          } />
          <Route path="/spectate/:code" element={<SpectatePage />} />
          <Route path="/tournaments" element={<TournamentsPage />} />
          <Route path="/tournament/:id" element={<TournamentBracketPage />} />

          {/* Rutas públicas */}
          <Route path="/rules" element={<RulesPage />} />
          <Route path="/rankings" element={<RankingsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/about" element={<AboutPage />} />
        </Route>

        {/* Rutas de juego (GameLayout - fullscreen) */}
        <Route element={<GameLayout />}>
          <Route path="/game/:id" element={<GamePage />} />
        </Route>

        {/* Página legacy de salas - redirigir a dashboard si está autenticado */}
        <Route path="/rooms" element={<Navigate to="/dashboard" replace />} />

        {/* Catch-all - redirigir a home */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
};
