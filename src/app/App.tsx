import { lazy, Suspense } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { Toaster } from "sonner";
import { queryClient } from "@/app/queryClient";
import { AdminGuard } from "@/components/AdminGuard";
import { AppShell } from "@/components/AppShell";
import { TeamGuard } from "@/components/TeamGuard";
import { PageState } from "@/components/ui/PageState";
import { AuthProvider } from "@/providers/AuthProvider";
import { SeasonProvider } from "@/providers/SeasonProvider";

const TeamSelectPage = lazy(() => import("@/pages/TeamSelectPage").then((module) => ({ default: module.TeamSelectPage })));
const TeamLoginPage = lazy(() => import("@/pages/TeamLoginPage").then((module) => ({ default: module.TeamLoginPage })));
const AdminLoginPage = lazy(() => import("@/pages/AdminLoginPage").then((module) => ({ default: module.AdminLoginPage })));
const AdminPage = lazy(() => import("@/pages/AdminPage").then((module) => ({ default: module.AdminPage })));
const AssociationStatsPage = lazy(() => import("@/pages/AssociationStatsPage").then((module) => ({ default: module.AssociationStatsPage })));
const AssociationMatchesPage = lazy(() => import("@/pages/AssociationMatchesPage").then((module) => ({ default: module.AssociationMatchesPage })));
const AssociationPlayersPage = lazy(() => import("@/pages/AssociationPlayersPage").then((module) => ({ default: module.AssociationPlayersPage })));
const DashboardPage = lazy(() => import("@/pages/DashboardPage").then((module) => ({ default: module.DashboardPage })));
const MatchesPage = lazy(() => import("@/pages/MatchesPage").then((module) => ({ default: module.MatchesPage })));
const MatchDetailPage = lazy(() => import("@/pages/MatchDetailPage").then((module) => ({ default: module.MatchDetailPage })));
const StandingsPage = lazy(() => import("@/pages/StandingsPage").then((module) => ({ default: module.StandingsPage })));
const PlayersPage = lazy(() => import("@/pages/PlayersPage").then((module) => ({ default: module.PlayersPage })));
const AttendancePage = lazy(() => import("@/pages/AttendancePage").then((module) => ({ default: module.AttendancePage })));
const OpponentsPage = lazy(() => import("@/pages/OpponentsPage").then((module) => ({ default: module.OpponentsPage })));
const StatisticsPage = lazy(() => import("@/pages/StatisticsPage").then((module) => ({ default: module.StatisticsPage })));
const LabPage = lazy(() => import("@/pages/LabPage").then((module) => ({ default: module.LabPage })));
const TeamAdminPage = lazy(() => import("@/pages/TeamAdminPage").then((module) => ({ default: module.TeamAdminPage })));
const PredictorPage = lazy(() => import("@/pages/PredictorPage").then((module) => ({ default: module.PredictorPage })));
const NotFoundPage = lazy(() => import("@/pages/NotFoundPage").then((module) => ({ default: module.NotFoundPage })));

function AppRoutes() {
  return (
    <Suspense fallback={<PageState type="loading" />}>
      <Routes>
        <Route path="/" element={<TeamSelectPage />} />
        <Route path="/stats" element={<AssociationStatsPage />} />
        <Route path="/wedstrijden" element={<AssociationMatchesPage />} />
        <Route path="/spelers" element={<AssociationPlayersPage />} />

        <Route path="/admin/login" element={<AdminLoginPage />} />
        <Route element={<AdminGuard />}>
          <Route path="/admin" element={<AdminPage />} />
        </Route>

        <Route path="/team/:teamId">
          <Route index element={<TeamLoginPage />} />
          <Route element={<TeamGuard />}>
            <Route element={<AppShell />}>
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="wedstrijden" element={<MatchesPage />} />
              <Route path="wedstrijden/:matchId" element={<MatchDetailPage />} />
              <Route path="stand" element={<StandingsPage />} />
              <Route path="spelers" element={<PlayersPage />} />
              <Route path="aanwezigheid" element={<AttendancePage />} />
              <Route path="tegenstanders" element={<OpponentsPage />} />
              <Route path="statistieken" element={<StatisticsPage />} />
              <Route path="experiment" element={<LabPage />} />
              <Route path="beheer" element={<TeamAdminPage />} />
              <Route path="voorspeller" element={<PredictorPage />} />
            </Route>
          </Route>
        </Route>

        <Route path="/stand" element={<Navigate to="/" replace />} />
        <Route path="/aanwezigheid" element={<Navigate to="/" replace />} />
        <Route path="/auth" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <SeasonProvider>
          <BrowserRouter>
            <AppRoutes />
          </BrowserRouter>
          <Toaster richColors position="top-center" />
        </SeasonProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
