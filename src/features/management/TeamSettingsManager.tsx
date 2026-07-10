import { PageState } from "@/components/ui/PageState";
import { ManagementMessage } from "@/features/management/ManagementMessage";
import { TeamAccessCodeForm } from "@/features/management/TeamAccessCodeForm";
import { TeamSettingsForm } from "@/features/management/TeamSettingsForm";
import { useTeamManagementData } from "@/features/management/managementQueries";

interface TeamSettingsManagerProps {
  teamId: string;
  seasonId: string | null;
  readOnly: boolean;
}

export function TeamSettingsManager({ teamId, seasonId, readOnly }: TeamSettingsManagerProps) {
  const query = useTeamManagementData(teamId, seasonId);

  if (!seasonId) return <PageState type="empty" title="Kies een seizoen">Teaminstellingen horen bij een seizoen.</PageState>;
  if (query.isLoading) return <PageState type="loading" />;
  if (query.isError || !query.data) return <PageState type="error" />;

  return (
    <div className="section-stack">
      {readOnly ? <ManagementMessage tone="warning">Dit seizoen is gearchiveerd. De instellingen en koppeling zijn alleen-lezen.</ManagementMessage> : null}
      <TeamSettingsForm
        key={`${teamId}:${seasonId}:${query.data.settings?.id ?? "new"}:${query.data.settings?.competition_id ?? "none"}:${query.data.settings?.nevobo_team_name ?? "none"}`}
        team={query.data.team}
        settings={query.data.settings}
        competitions={query.data.competitions}
        seasonId={seasonId}
        readOnly={readOnly}
      />
      <TeamAccessCodeForm teamId={teamId} />
    </div>
  );
}
