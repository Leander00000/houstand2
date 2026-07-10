import { Navigate, Outlet, useLocation, useParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { PageState } from "@/components/ui/PageState";

export function TeamGuard() {
  const { teamId } = useParams<{ teamId: string }>();
  const location = useLocation();
  const { role, teamId: unlockedTeamId, loading } = useAuth();

  if (loading) return <PageState type="loading" />;
  if (role === "admin" || (role === "team" && unlockedTeamId === teamId)) return <Outlet />;

  const from = `${location.pathname}${location.search}${location.hash}`;
  return <Navigate to={`/team/${teamId ?? ""}`} state={{ from }} replace />;
}
