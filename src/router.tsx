import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

// Layouts
import { MainLayout } from './ui/layouts/MainLayout';
import { AuthLayout } from './ui/layouts/AuthLayout';
import { GameLayout } from './ui/layouts/GameLayout';

// Componentes
import { ProtectedRoute } from './components/ProtectedRoute';
import { ScrollToTop } from './components/ScrollToTop';
import { Soundtrack } from './ui/components/MusicToggle';

// Páginas (Landing y auth se cargan de inmediato; el resto bajo demanda)
import { LandingPage } from './ui/pages/landing/LandingPage';
import { LoginPage } from './ui/pages/LoginPage';
import { RegisterPage } from './ui/pages/RegisterPage';
import { ForgotPasswordPage } from './ui/pages/ForgotPasswordPage';
import { ResetPasswordPage } from './ui/pages/ResetPasswordPage';
const DashboardPage = lazy(() => import('./ui/pages/dashboard/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const GamePage = lazy(() => import('./ui/pages/GamePage').then((m) => ({ default: m.GamePage })));
const RulesPage = lazy(() => import('./ui/pages/RulesPage').then((m) => ({ default: m.RulesPage })));
const ProfilePage = lazy(() => import('./ui/pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const RankingsPage = lazy(() => import('./ui/pages/RankingsPage').then((m) => ({ default: m.RankingsPage })));
const HistoryPage = lazy(() => import('./ui/pages/HistoryPage').then((m) => ({ default: m.HistoryPage })));
const FriendsPage = lazy(() => import('./ui/pages/FriendsPage').then((m) => ({ default: m.FriendsPage })));
const SettingsPage = lazy(() => import('./ui/pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AboutPage = lazy(() => import('./ui/pages/AboutPage').then((m) => ({ default: m.AboutPage })));
const PlayAIPage = lazy(() => import('./ui/pages/PlayAIPage').then((m) => ({ default: m.PlayAIPage })));
const CreateRoomPage = lazy(() => import('./ui/pages/CreateRoomPage').then((m) => ({ default: m.CreateRoomPage })));
const WaitingRoomPage = lazy(() => import('./ui/pages/WaitingRoomPage').then((m) => ({ default: m.WaitingRoomPage })));
const MatchmakingPage = lazy(() => import('./ui/pages/MatchmakingPage').then((m) => ({ default: m.MatchmakingPage })));
const PostGameAnalysis = lazy(() => import('./ui/pages/PostGameAnalysisPage').then((m) => ({ default: m.PostGameAnalysis })));
const AchievementsPage = lazy(() => import('./ui/pages/AchievementsPage').then((m) => ({ default: m.AchievementsPage })));
const SpectatePage = lazy(() => import('./ui/pages/SpectatePage').then((m) => ({ default: m.SpectatePage })));
const TournamentsPage = lazy(() => import('./ui/pages/TournamentsPage').then((m) => ({ default: m.TournamentsPage })));
const GuestPlayPage = lazy(() => import('./ui/pages/GuestPlayPage').then((m) => ({ default: m.GuestPlayPage })));
const TournamentBracketPage = lazy(() => import('./ui/pages/TournamentBracketPage').then((m) => ({ default: m.TournamentBracketPage })));

const RouteFallback: React.FC = () => (
  <div className="route-fallback" role="status" aria-live="polite">
    <img src="/logo-principal.svg" alt="" className="route-fallback-logo" />
    <span className="visually-hidden">Cargando…</span>
  </div>
);


export const Router: React.FC = () => {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <Soundtrack />
      <Suspense fallback={<RouteFallback />}>
      <Routes>
        {/* Ruta raíz - Landing Page (pública) */}
        <Route path="/" element={<LandingPage />} />
        {/* Probar sin cuenta: una partida contra la IA (nivel Medio) */}
        <Route path="/probar" element={<GuestPlayPage />} />
        <Route path="/try" element={<Navigate to="/probar" replace />} />

        {/* Rutas de autenticación (AuthLayout) */}
        <Route element={<AuthLayout />}>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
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
      </Suspense>
    </BrowserRouter>
  );
};
