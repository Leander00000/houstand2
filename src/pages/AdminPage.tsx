import { useState, type ReactNode } from "react";
import { Activity, CalendarDays, KeyRound, LogOut, Shield, Users } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { PageHeading } from "@/components/PageHeading";
import { SeasonTabs } from "@/components/SeasonTabs";
import { Button } from "@/components/ui/Button";
import { AdminPinForm } from "@/features/management/AdminPinForm";
import { AdminTeamsManager } from "@/features/management/AdminTeamsManager";
import { ManagementTabs } from "@/features/management/ManagementTabs";
import { MonitoringPanel } from "@/features/management/MonitoringPanel";
import { SeasonRollover } from "@/features/management/SeasonRollover";
import type { AdminSection } from "@/features/management/managementTypes";
import { useAuth } from "@/hooks/useAuth";
import { useSeason } from "@/hooks/useSeason";

const sections = [
  { value: "teams", label: "Teams", icon: <Users size={17} aria-hidden="true" /> },
  { value: "seasons", label: "Seizoenen", icon: <CalendarDays size={17} aria-hidden="true" /> },
  { value: "monitoring", label: "Monitoring", icon: <Activity size={17} aria-hidden="true" /> },
  { value: "pin", label: "Pincode", icon: <KeyRound size={17} aria-hidden="true" /> },
] satisfies Array<{ value: AdminSection; label: string; icon: ReactNode }>;

export function AdminPage() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const { selectedSeason, selectedSeasonId } = useSeason();
  const [section, setSection] = useState<AdminSection>("teams");
  const readOnly = selectedSeason?.status === "archived";

  const signOut = async () => {
    await logout();
    navigate("/");
  };

  return (
    <main className="page page--public">
      <div className="container">
        <div className="public-topbar" style={{ justifyContent: "space-between" }}>
          <Link className="brand" to="/">
            <span className="brand-mark"><Shield size={18} aria-hidden="true" /></span>
            <span>Hou Stand · Admin</span>
          </Link>
          <Button variant="ghost" onClick={signOut}><LogOut size={17} aria-hidden="true" /> Uitloggen</Button>
        </div>
        <PageHeading description="Teams, competities, seizoenen, synchronisatie en monitoring.">Beheer</PageHeading>
        <SeasonTabs />
        <ManagementTabs label="Verenigingsbeheer" value={section} options={sections} onChange={setSection} />
        {section === "teams" ? <AdminTeamsManager seasonId={selectedSeasonId} readOnly={readOnly} /> : null}
        {section === "seasons" ? <SeasonRollover /> : null}
        {section === "monitoring" ? <MonitoringPanel seasonId={selectedSeason?.status === "active" ? selectedSeasonId : null} /> : null}
        {section === "pin" ? <AdminPinForm /> : null}
      </div>
    </main>
  );
}
