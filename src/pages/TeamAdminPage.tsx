import { useState, type ReactNode } from "react";
import { BarChart3, Settings, Users } from "lucide-react";
import { useParams } from "react-router-dom";
import { TeamPage } from "@/components/TeamPage";
import { GraphPlacementManager } from "@/features/management/GraphPlacementManager";
import { ManagementTabs } from "@/features/management/ManagementTabs";
import { TeamPlayersManager } from "@/features/management/TeamPlayersManager";
import { TeamSettingsManager } from "@/features/management/TeamSettingsManager";
import type { TeamSection } from "@/features/management/managementTypes";
import { useSeason } from "@/hooks/useSeason";

const sections = [
  { value: "players", label: "Spelers", icon: <Users size={17} aria-hidden="true" /> },
  { value: "settings", label: "Team", icon: <Settings size={17} aria-hidden="true" /> },
  { value: "graphs", label: "Grafieken", icon: <BarChart3 size={17} aria-hidden="true" /> },
] satisfies Array<{ value: TeamSection; label: string; icon: ReactNode }>;

export function TeamAdminPage() {
  const { teamId = "" } = useParams<{ teamId: string }>();
  const { selectedSeason, selectedSeasonId } = useSeason();
  const [section, setSection] = useState<TeamSection>("players");
  const readOnly = selectedSeason?.status === "archived";

  return (
    <TeamPage title="Beheer" description="Spelers, teaminstellingen, toegang en grafiekindeling.">
      <ManagementTabs label="Teambeheer" value={section} options={sections} onChange={setSection} />
      {section === "players" ? <TeamPlayersManager teamId={teamId} seasonId={selectedSeasonId} readOnly={readOnly} /> : null}
      {section === "settings" ? <TeamSettingsManager teamId={teamId} seasonId={selectedSeasonId} readOnly={readOnly} /> : null}
      {section === "graphs" ? <GraphPlacementManager teamId={teamId} /> : null}
    </TeamPage>
  );
}
