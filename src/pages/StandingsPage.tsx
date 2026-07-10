import { useMemo, useState } from "react";
import { Info } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { MetricCard } from "@/components/MetricCard";
import { TeamPage } from "@/components/TeamPage";
import { PageState } from "@/components/ui/PageState";
import { useCompetitionMatches, useTeam } from "@/data/queries";
import { buildDetailedStandings, sortStandings, type StandingsSort } from "@/features/team-insights/standings";
import "@/features/team-insights/team-insights.css";
import { useSeason } from "@/hooks/useSeason";

const sortLabels: Record<StandingsSort, string> = {
  points: "Op competitiepunten",
  performance: "Op prestatiescore",
  pointsFor: "Op punten voor",
  played: "Op wedstrijden gespeeld",
};

export function StandingsPage() {
  const { teamId = "" } = useParams<{ teamId: string }>();
  const { selectedSeasonId } = useSeason();
  const teamQuery = useTeam(teamId, selectedSeasonId);
  const [sort, setSort] = useState<StandingsSort>("points");
  const setting = teamQuery.data?.team_season_settings?.[0];
  const matchesQuery = useCompetitionMatches(selectedSeasonId, setting?.competition_id ?? null);
  const teamName = setting?.nevobo_team_name ?? teamQuery.data?.name ?? "";
  const poolMatches = useMemo(
    () => matchesQuery.data ?? [],
    [matchesQuery.data],
  );
  const officialStandings = useMemo(
    () => buildDetailedStandings(poolMatches, setting?.set_count ?? 4),
    [poolMatches, setting?.set_count],
  );
  const standings = sortStandings(officialStandings, sort);
  const totals = officialStandings.reduce((sum, row) => ({
    played: sum.played + row.played,
    points: sum.points + row.points,
    setsFor: sum.setsFor + row.setsFor,
    pointsFor: sum.pointsFor + row.pointsFor,
    pointsAgainst: sum.pointsAgainst + row.pointsAgainst,
  }), { played: 0, points: 0, setsFor: 0, pointsFor: 0, pointsAgainst: 0 });

  if (teamQuery.isLoading || matchesQuery.isLoading) return <TeamPage title="Stand"><PageState type="loading" /></TeamPage>;
  if (teamQuery.isError || matchesQuery.isError || !teamQuery.data) return <TeamPage title="Stand"><PageState type="error">De stand kon niet worden geladen.</PageState></TeamPage>;

  return (
    <TeamPage
      title="Stand"
      description={setting?.competitions?.name ?? "De poule is nog niet ingesteld."}
      actions={(
        <label className="standings-sort">
          <span className="sr-only">Stand sorteren</span>
          <select className="select" value={sort} onChange={(event) => setSort(event.target.value as StandingsSort)}>
            {(Object.keys(sortLabels) as StandingsSort[]).map((value) => <option key={value} value={value}>{sortLabels[value]}</option>)}
          </select>
        </label>
      )}
    >
      {officialStandings.length === 0 ? <PageState type="empty">Nog geen uitslagen voor deze poule.</PageState> : (
        <>
          <div className="metric-grid standings-metrics">
            <MetricCard label="Teams" value={officialStandings.length} />
            <MetricCard label="Wedstrijden" value={totals.played / 2} />
            <MetricCard label="Sets gespeeld" value={totals.setsFor} />
            <MetricCard label="Punten gespeeld" value={totals.pointsFor} />
          </div>
          <div className="table-shell standings-table-shell">
            <table className="table standings-table">
              <thead><tr><th>Pos.</th><th>Team</th><th>Wed.</th><th>W</th><th>G</th><th>V</th><th>Pt</th><th>Sets</th><th>Saldo</th><th>PV</th><th>PT</th><th title="Combinatie van set- en puntprestaties, gewogen naar sterkte van tegenstanders."><span className="score-heading">Score <Info size={13} /></span></th></tr></thead>
              <tbody>{standings.map((row) => {
                const ownTeam = row.team === teamName;
                return (
                  <tr
                    key={row.team}
                    className={ownTeam ? "position-highlight" : undefined}
                  >
                    <td className="table-number"><strong>{row.position}</strong></td>
                    <td className={ownTeam ? "own-team-cell" : undefined}>
                      <Link
                        className="standings-team-link"
                        to={ownTeam ? `/team/${teamId}/statistieken` : `/team/${teamId}/tegenstanders?opponent=${encodeURIComponent(row.team)}`}
                      >
                        <strong>{row.team}</strong>
                      </Link>
                    </td>
                    <td className="table-number">{row.played}</td>
                    <td className="table-number">{row.won}</td>
                    <td className="table-number">{row.drawn}</td>
                    <td className="table-number">{row.lost}</td>
                    <td className="table-number"><strong>{row.points}</strong></td>
                    <td className="table-number">{row.setsFor}–{row.setsAgainst}</td>
                    <td className={`table-number diff-${row.setDifference > 0 ? "positive" : row.setDifference < 0 ? "negative" : "neutral"}`}>{row.setDifference > 0 ? "+" : ""}{row.setDifference}</td>
                    <td className="table-number">{row.pointsFor}</td>
                    <td className="table-number">{row.pointsAgainst}</td>
                    <td><strong className={`performance-score performance-score--${row.performance >= 70 ? "high" : row.performance >= 40 ? "medium" : "low"}`}>{row.performance}</strong></td>
                  </tr>
                );
              })}</tbody>
              <tfoot><tr><td /><td><strong>Totaal</strong></td><td className="table-number">{totals.played / 2}</td><td colSpan={3} /><td className="table-number">{totals.points}</td><td className="table-number">{totals.setsFor}</td><td /><td className="table-number">{totals.pointsFor}</td><td className="table-number">{totals.pointsAgainst}</td><td /></tr></tfoot>
            </table>
          </div>
          <p className="table-help">De positie blijft de officiële rang op competitiepunten, ook als je de tabel op een andere waarde sorteert.</p>
        </>
      )}
    </TeamPage>
  );
}
