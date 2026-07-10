import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowUpDown } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { TeamPage } from "@/components/TeamPage";
import { Button } from "@/components/ui/Button";
import { PageState } from "@/components/ui/PageState";
import { queryKeys, useCompetitionMatches, useMemberships, usePresence, useTeam, useTeamMatches } from "@/data/queries";
import type { Match } from "@/domain/models";
import { hasRecordedResult, isIncludedForTeam, opponentFor, performanceLabel, pointBalance, setFlow, teamScore, teamSide } from "@/features/team-insights/matchMetrics";
import { ReadinessBadge } from "@/features/team-insights/ReadinessBadge";
import { computeMatchReadiness, isMixedTeamName } from "@/features/team-insights/readiness";
import { SetFlowBadges } from "@/features/team-insights/SetFlowBadges";
import { buildDetailedStandings } from "@/features/team-insights/standings";
import "@/features/team-insights/team-insights.css";
import { useSeason } from "@/hooks/useSeason";
import { formatShortDate, todayInAmsterdam } from "@/lib/dates";
import { requireSupabase } from "@/lib/supabase";

type Scope = "team" | "pool";

function signed(value: number): string {
  return `${value > 0 ? "+" : ""}${value}`;
}

export function MatchesPage() {
  const { teamId = "" } = useParams<{ teamId: string }>();
  const navigate = useNavigate();
  const { selectedSeasonId, selectedSeason } = useSeason();
  const teamQuery = useTeam(teamId, selectedSeasonId);
  const teamMatchesQuery = useTeamMatches(teamId, selectedSeasonId);
  const membershipsQuery = useMemberships(teamId, selectedSeasonId);
  const presenceQuery = usePresence(teamId, selectedSeasonId);
  const queryClient = useQueryClient();
  const [scope, setScope] = useState<Scope>("team");
  const [ascending, setAscending] = useState(true);
  const setting = teamQuery.data?.team_season_settings?.[0];
  const poolMatchesQuery = useCompetitionMatches(selectedSeasonId, setting?.competition_id ?? null);
  const teamName = setting?.nevobo_team_name ?? teamQuery.data?.name ?? "";
  const poolMatches = useMemo(
    () => poolMatchesQuery.data ?? [],
    [poolMatchesQuery.data],
  );
  const standings = useMemo(
    () => buildDetailedStandings(poolMatches, setting?.set_count ?? 4),
    [poolMatches, setting?.set_count],
  );
  const positionByTeam = new Map(standings.map((row) => [row.team, row.position]));
  const teamMatches = [...(teamMatchesQuery.data ?? [])].sort((a, b) => a.match_date.localeCompare(b.match_date) || (a.match_time ?? "").localeCompare(b.match_time ?? ""));
  const displayTeamMatches = ascending ? teamMatches : [...teamMatches].reverse();
  const displayPoolMatches = ascending ? poolMatches : [...poolMatches].reverse();
  const today = todayInAmsterdam();
  const playedMatches = displayTeamMatches.filter((match) => hasRecordedResult(match) || match.match_date < today);
  const upcomingMatches = displayTeamMatches.filter((match) => !hasRecordedResult(match) && match.match_date >= today);
  const presenceByMatch = new Map<string, typeof presenceQuery.data>();
  for (const row of presenceQuery.data ?? []) {
    const rows = presenceByMatch.get(row.match_id) ?? [];
    rows.push(row);
    presenceByMatch.set(row.match_id, rows);
  }
  const readOnly = selectedSeason?.status === "archived";
  const showFemaleRequirement = Boolean(
    setting?.min_female
    && isMixedTeamName(teamQuery.data?.name, setting.nevobo_team_name),
  );

  const inclusionMutation = useMutation({
    mutationFn: async ({ matchId, included }: { matchId: string; included: boolean }) => {
      const { error } = await requireSupabase()
        .from("match_teams")
        .update({ included_in_stats: included })
        .eq("match_id", matchId)
        .eq("team_id", teamId);
      if (error) throw error;
    },
    onMutate: async ({ matchId, included }) => {
      const key = queryKeys.teamMatches(teamId, selectedSeasonId);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<Match[]>(key);
      queryClient.setQueryData<Match[]>(key, (current) => current?.map((match) => match.id === matchId ? {
        ...match,
        match_teams: match.match_teams?.map((row) => row.team_id === teamId ? { ...row, included_in_stats: included } : row),
      } : match));
      return { previous, key };
    },
    onError: (error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(context.key, context.previous);
      toast.error(error instanceof Error ? error.message : "De statistiekkeuze kon niet worden opgeslagen.");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.teamMatches(teamId, selectedSeasonId) }),
  });

  if (teamQuery.isLoading || teamMatchesQuery.isLoading || poolMatchesQuery.isLoading || membershipsQuery.isLoading || presenceQuery.isLoading) {
    return <TeamPage title="Wedstrijden"><PageState type="loading" /></TeamPage>;
  }
  if (teamQuery.isError || teamMatchesQuery.isError || !teamQuery.data) {
    return <TeamPage title="Wedstrijden"><PageState type="error">De wedstrijden konden niet worden geladen.</PageState></TeamPage>;
  }

  const openMatch = (match: Match) => navigate(`/team/${teamId}/wedstrijden/${match.id}`);
  return (
    <TeamPage title="Wedstrijden" description="Programma, uitslagen, prestaties en wedstrijdbereidheid.">
      <div className="team-page-tabs" role="group" aria-label="Wedstrijdweergave">
        <button type="button" aria-pressed={scope === "team"} onClick={() => setScope("team")}>{teamQuery.data.name}</button>
        <button type="button" aria-pressed={scope === "pool"} onClick={() => setScope("pool")}>Alle teams</button>
        <Button variant="ghost" size="small" onClick={() => setAscending((current) => !current)}><ArrowUpDown size={15} /> {ascending ? "Oudst eerst" : "Nieuwst eerst"}</Button>
      </div>

      {scope === "team" ? (
        <div className="section-stack">
          <section>
            <h2 className="section-label">Gespeelde wedstrijden</h2>
            {playedMatches.length ? (
              <div className="table-shell">
                <table className="table insight-match-table">
                  <thead><tr><th>Stats</th><th>#</th><th>Datum</th><th>Pos.</th><th>Tegenstander</th><th>Score</th><th>Prestatie</th><th>Setverloop</th><th>+/−</th></tr></thead>
                  <tbody>{playedMatches.map((match) => {
                    const side = teamSide(match, teamName);
                    const opponent = opponentFor(match, teamName) ?? "–";
                    const score = teamScore(match, teamName);
                    const resultRecorded = hasRecordedResult(match);
                    const included = isIncludedForTeam(match, teamId);
                    const balance = pointBalance(match, teamName);
                    const matchNumber = teamMatches.findIndex((row) => row.id === match.id) + 1;
                    const result = score && resultRecorded ? (score.own > score.opponent ? "win" : score.own < score.opponent ? "loss" : "draw") : "planned";
                    return (
                      <tr key={match.id} className={`table-link match-result-row match-result-row--${result} ${included ? "" : "match-result-row--excluded"}`} onClick={() => openMatch(match)}>
                        <td onClick={(event) => event.stopPropagation()}>
                          <button
                            type="button"
                            className="stats-switch"
                            role="switch"
                            aria-checked={included}
                            aria-label={`${included ? "Uitsluiten uit" : "Meetellen bij"} statistieken`}
                            disabled={readOnly || inclusionMutation.isPending}
                            onClick={() => inclusionMutation.mutate({ matchId: match.id, included: !included })}
                          ><span /></button>
                        </td>
                        <td className="table-number">{matchNumber}</td>
                        <td>{formatShortDate(match.match_date)}</td>
                        <td className="table-number">{positionByTeam.get(opponent) ?? "–"}</td>
                        <td>
                          <Link className="match-table-link" to={`/team/${teamId}/wedstrijden/${match.id}`} onClick={(event) => event.stopPropagation()}>
                            <span className={`home-away-tag home-away-tag--${side}`}>{side === "home" ? "T" : "U"}</span><strong>{opponent}</strong>
                          </Link>
                        </td>
                        <td className="table-number"><strong>{score && resultRecorded ? `${score.own}–${score.opponent}` : "–"}</strong></td>
                        <td><span className={`performance-tag performance-tag--${result}`}>{score && resultRecorded ? performanceLabel(score.own, score.opponent) : "Nog geen uitslag"}</span></td>
                        <td><SetFlowBadges flow={setFlow(match, teamName)} /></td>
                        <td className={`table-number diff-${balance.difference > 0 ? "positive" : balance.difference < 0 ? "negative" : "neutral"}`}>{balance.hasPointData ? signed(balance.difference) : "–"}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            ) : <PageState type="empty">Nog geen gespeelde wedstrijden.</PageState>}
          </section>

          <section>
            <h2 className="section-label">Aankomende wedstrijden</h2>
            {upcomingMatches.length ? (
              <div className="table-shell">
                <table className="table upcoming-match-table">
                  <thead><tr><th>#</th><th>Datum</th><th>Tegenstander</th><th>Aanwezigheid</th>{showFemaleRequirement ? <th>Vrouwen</th> : null}<th>Rollen</th><th>Status</th></tr></thead>
                  <tbody>{upcomingMatches.map((match) => {
                    const opponent = opponentFor(match, teamName) ?? "–";
                    const readiness = setting ? computeMatchReadiness(
                      membershipsQuery.data ?? [],
                      presenceByMatch.get(match.id) ?? [],
                      {
                        playingSystem: setting.playing_system,
                        hasLibero: setting.has_libero,
                        minFemale: setting.min_female,
                        teamNames: [teamQuery.data?.name, setting.nevobo_team_name],
                      },
                      match.match_date,
                    ) : null;
                    const snapshot = readiness?.status === "problem" ? readiness.possible : readiness?.current;
                    return (
                      <tr key={match.id} className="table-link" onClick={() => openMatch(match)}>
                        <td className="table-number">{teamMatches.findIndex((row) => row.id === match.id) + 1}</td>
                        <td>{formatShortDate(match.match_date)}</td>
                        <td>
                          <Link className="match-table-link" to={`/team/${teamId}/wedstrijden/${match.id}`} onClick={(event) => event.stopPropagation()}>
                            <span className={`home-away-tag home-away-tag--${teamSide(match, teamName)}`}>{teamSide(match, teamName) === "home" ? "T" : "U"}</span><strong>{opponent}</strong>
                          </Link>
                        </td>
                        <td>{readiness ? <><strong className="mono">{readiness.current.playerCount}</strong> aanwezig{readiness.openCount ? <span className="muted"> · {readiness.openCount} open</span> : null}</> : "–"}</td>
                        {showFemaleRequirement ? <td className="table-number">{readiness ? `${readiness.current.femaleCount}/${readiness.minFemale}` : "–"}</td> : null}
                        <td>{snapshot?.roleShortages.length ? <span className="shortage-text">{snapshot.roleShortages.map((shortage) => shortage.role).join(", ")} tekort</span> : <span className="success-text">OK</span>}</td>
                        <td>{readiness ? <ReadinessBadge status={readiness.status} /> : "–"}</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
            ) : <PageState type="empty">Geen aankomende wedstrijden.</PageState>}
          </section>
        </div>
      ) : displayPoolMatches.length ? (
        <div className="table-shell">
          <table className="table pool-match-table">
            <thead><tr><th>Datum</th><th>Thuis</th><th>Score</th><th>Uit</th></tr></thead>
            <tbody>{displayPoolMatches.map((match) => {
              const ownMatch = match.home_team === teamName || match.away_team === teamName;
              return (
                <tr key={match.id} className={ownMatch ? "table-link position-highlight" : undefined} onClick={() => ownMatch && openMatch(match)}>
                  <td>{ownMatch ? <Link className="match-table-link" to={`/team/${teamId}/wedstrijden/${match.id}`} onClick={(event) => event.stopPropagation()}>{formatShortDate(match.match_date)}</Link> : formatShortDate(match.match_date)}</td>
                  <td className={match.home_team === teamName ? "own-team-cell" : undefined}>{match.home_team}</td>
                  <td className="table-number"><strong>{hasRecordedResult(match) ? `${match.home_score}–${match.away_score}` : "–"}</strong></td>
                  <td className={match.away_team === teamName ? "own-team-cell" : undefined}>{match.away_team}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      ) : <PageState type="empty">Geen wedstrijden voor deze poule.</PageState>}
    </TeamPage>
  );
}
