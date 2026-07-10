import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { PageState } from "@/components/ui/PageState";

export function AdminGuard() {
  const { role, loading } = useAuth();
  if (loading) return <PageState type="loading" />;
  return role === "admin" ? <Outlet /> : <Navigate to="/admin/login" replace />;
}
