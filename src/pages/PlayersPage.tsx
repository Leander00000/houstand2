import { useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { MetricCard } from "@/components/MetricCard";
import { TeamPage } from "@/components/TeamPage";
import { Badge } from "@/components/ui/Badge";
import { PageState } from "@/components/ui/PageState";
import { useLineups, useMemberships, usePresence, useTeamMatches } from "@/data/queries";
import { attendanceByMatch, buildTeamPlayerMetrics } from "@/features/team-insights/playerMetrics";
import { PlayerInsightsCharts } from "@/features/team-insights/PlayerInsightsCharts";
import { PlayerReportDialog } from "@/features/team-insights/PlayerReportDialog";
import "@/features/team-insights/team-insights.css";
import { useSeason } from "@/hooks/useSeason";

export function PlayersPage() {
  const { teamId = "" } = useParams<{ teamId: string }>();
  const { selectedSeasonId } = useSeason();
  const membershipsQuery = useMemberships(teamId, selectedSeasonId);
  const matchesQuery = useTeamMatches(teamId, selectedSeasonId);
  const presenceQuery = usePresence(teamId, selectedSeasonId);
  const lineupsQuery = useLineups(teamId, selectedSeasonId);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const memberships = useMemo(() => membershipsQuery.data ?? [], [membershipsQuery.data]);
  const matches = useMemo(() => matchesQuery.data ?? [], [matchesQuery.data]);
  const presence = useMemo(() => presenceQuery.data ?? [], [presenceQuery.data]);
  const lineups = useMemo(() => lineupsQuery.data ?? [], [lineupsQuery.data]);
  const metrics = useMemo(
    () => buildTeamPlayerMetrics(memberships, matches, presence, lineups),
    [lineups, matches, memberships, presence],
  );
  const matchAttendance = useMemo(
    () => attendanceByMatch(memberships, matches, presence, teamId),
    [matches, memberships, presence, teamId],
  );
  const selectedMetrics = metrics.find((row) => row.membership.player_id === selectedPlayerId) ?? null;
  const setCount = new Set(lineups.map((row) => `${row.match_id}:${row.set_number}`)).size;
  const knownStatuses = presence.filter((row) => row.status !== "unknown").length;

  if (membershipsQuery.isLoading || matchesQuery.isLoading || presenceQuery.isLoading || lineupsQuery.isLoading) {
    return <TeamPage title="Spelers"><PageState type="loading" /></TeamPage>;
  }
  if (membershipsQuery.isError || matchesQuery.isError || presenceQuery.isError || lineupsQuery.isError) {
    return <TeamPage title="Spelers"><PageState type="error">De spelerstatistieken konden niet worden geladen.</PageState></TeamPage>;
  }

  return (
    <TeamPage title="Spelers" description="Aanwezigheid, rollen en speeltijd per speler.">
      <div className="metric-grid">
        <MetricCard label="Actieve spelers" value={memberships.filter((item) => item.status === "active").length} />
        <MetricCard label="Wedstrijden met uitslag" value={matchAttendance.length} />
        <MetricCard label="Ingevulde statussen" value={knownStatuses} />
        <MetricCard label="Sets met opstelling" value={setCount} />
      </div>

      {metrics.length === 0 ? <PageState type="empty">Geen spelers voor dit seizoen.</PageState> : (
        <>
          <section className="player-reports-section">
            <h2 className="section-label">Rapportkaarten</h2>
            <div className="player-report-grid">
              {metrics.map((row) => {
                const membership = row.membership;
                const player = membership.players;
                const roles = [...(player?.player_roles ?? [])].sort((a, b) => a.priority - b.priority).map((role) => role.role).join(" · ");
                return (
                  <button key={membership.id} type="button" className="player-report-card glass-card" onClick={() => setSelectedPlayerId(membership.player_id)}>
                    <div><strong>#{membership.shirt_number}</strong><span>{roles || "–"}</span></div>
                    <h3>{player?.first_name} {player?.last_name}</h3>
                    <p><span>{row.attendancePercentage}% aanwezig</span><span>{row.setsPlayed} sets</span></p>
                    <Badge tone={membership.status === "active" ? "active" : "archived"}>{membership.status === "active" ? "Actief" : "Inactief"}</Badge>
                  </button>
                );
              })}
            </div>
          </section>
          <PlayerInsightsCharts metrics={metrics} attendanceMatches={matchAttendance} />
        </>
      )}
      {selectedMetrics ? <PlayerReportDialog metrics={selectedMetrics} onClose={() => setSelectedPlayerId(null)} /> : null}
    </TeamPage>
  );
}
