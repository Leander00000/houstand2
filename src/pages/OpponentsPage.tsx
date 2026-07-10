import { useMemo, useState } from "react";
import { ClipboardList } from "lucide-react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { MatchScore } from "@/components/MatchScore";
import { MetricCard } from "@/components/MetricCard";
import { TeamPage } from "@/components/TeamPage";
import { Card, CardHeader } from "@/components/ui/Card";
import { PageState } from "@/components/ui/PageState";
import { useCompetitionMatches, useOpponentHistoryMatches, useSeasons, useTeam } from "@/data/queries";
import { commonOpponentComparisons, flowLabel, opponentSummary } from "@/features/team-insights/opponents";
import { hasRecordedResult, teamResult } from "@/features/team-insights/matchMetrics";
import { buildDetailedStandings } from "@/features/team-insights/standings";
import { useTeamMatchNotes } from "@/features/team-insights/useTeamMatchNotes";
import "@/features/team-insights/team-insights.css";
import { useSeason } from "@/hooks/useSeason";
import { formatShortDate } from "@/lib/dates";

type OpponentTab = "overview" | "comparison" | "history";

function signed(value: number | null): string {
  if (value === null) return "–";
  return `${value > 0 ? "+" : ""}${value}`;
}

export function OpponentsPage() {
  const { teamId = "" } = useParams<{ teamId: string }>();
  const { selectedSeasonId } = useSeason();
  const [searchParams, setSearchParams] = useSearchParams();
  const [tab, setTab] = useState<OpponentTab>("overview");
  const teamQuery = useTeam(teamId, selectedSeasonId);
  const seasonsQuery = useSeasons();
  const notesQuery = useTeamMatchNotes(teamId);
  const setting = teamQuery.data?.team_season_settings?.[0];
  const matchesQuery = useCompetitionMatches(selectedSeasonId, setting?.competition_id ?? null);
  const teamName = setting?.nevobo_team_name ?? teamQuery.data?.name ?? "";
  const matches = useMemo(
    () => matchesQuery.data ?? [],
    [matchesQuery.data],
  );
  const standings = useMemo(
    () => buildDetailedStandings(matches, setting?.set_count ?? 4),
    [matches, setting?.set_count],
  );
  const opponents = [...new Set(matches.flatMap((match) => [match.home_team, match.away_team]).filter((name) => name !== teamName))].sort((a, b) => a.localeCompare(b, "nl"));
  const requestedOpponent = searchParams.get("opponent") ?? "";
  const opponent = opponents.includes(requestedOpponent) ? requestedOpponent : opponents[0] ?? "";
  const historyMatchesQuery = useOpponentHistoryMatches({
    teamName,
    opponent,
    currentSeasonId: selectedSeasonId,
    enabled: tab === "history",
  });
  const summary = opponentSummary(matches, opponent, standings);
  const direct = matches.filter(hasRecordedResult).filter((match) =>
    (match.home_team === teamName && match.away_team === opponent) || (match.away_team === teamName && match.home_team === opponent));
  const comparisons = commonOpponentComparisons(matches, opponent, teamName, standings);
  const comparisonTotals = comparisons.reduce((total, row) => ({
    sets: total.sets + (row.setDifference ?? 0),
    points: total.points + (row.pointDifference ?? 0),
    compared: total.compared + (row.ourMatch ? 1 : 0),
  }), { sets: 0, points: 0, compared: 0 });
  const notesByMatch = new Map((notesQuery.data ?? []).map((note) => [note.match_id, note.notes]));
  const seasonNames = new Map((seasonsQuery.data ?? []).map((season) => [season.id, season.name]));
  const historicalDirect = historyMatchesQuery.data ?? [];
  const recentForm = matches.filter(hasRecordedResult).filter((match) => match.home_team === opponent || match.away_team === opponent)
    .sort((a, b) => a.match_date.localeCompare(b.match_date)).slice(-3).map((match) => teamResult(match, opponent));

  if (teamQuery.isLoading || matchesQuery.isLoading) return <TeamPage title="Tegenstanders"><PageState type="loading" /></TeamPage>;
  if (teamQuery.isError || matchesQuery.isError || !teamQuery.data) return <TeamPage title="Tegenstanders"><PageState type="error">De tegenstanders konden niet worden geladen.</PageState></TeamPage>;

  return (
    <TeamPage title="Tegenstanders" description="Analyse, onderlinge duels en vergelijking via gemeenschappelijke tegenstanders.">
      {opponents.length === 0 ? <PageState type="empty">Geen tegenstanders gevonden in deze poule.</PageState> : (
        <div className="opponent-layout">
          <aside className="card opponent-list" aria-label="Tegenstanders">
            {opponents.map((name) => <button key={name} type="button" className="opponent-button" aria-current={name === opponent ? "true" : undefined} onClick={() => setSearchParams({ opponent: name })}>{name}</button>)}
          </aside>
          <div className="section-stack opponent-content">
            <div className="metric-grid">
              <MetricCard label="Positie" value={summary.standing ? `#${summary.standing.position}` : "–"} />
              <MetricCard label="W · G · V" value={`${summary.wins} · ${summary.draws} · ${summary.losses}`} />
              <MetricCard label="Sets voor · tegen" value={`${summary.setsFor} · ${summary.setsAgainst}`} />
              <MetricCard label="Punten +/−" value={signed(summary.pointsFor - summary.pointsAgainst)} tone={summary.pointsFor >= summary.pointsAgainst ? "success" : "danger"} />
            </div>
            <Card>
              <CardHeader description={`Recente vorm: ${recentForm.map((result) => result === "win" ? "W" : result === "draw" ? "G" : "V").join(" · ") || "nog geen uitslagen"}`}><ClipboardList size={17} /> Profiel {opponent}</CardHeader>
              <p className="opponent-summary-text">{opponent} staat {summary.standing ? `${summary.standing.position}e` : "nog niet geklasseerd"} en heeft {summary.wins} van de {summary.played} gespeelde wedstrijden gewonnen. De setbalans is {summary.setsFor - summary.setsAgainst >= 0 ? "+" : ""}{summary.setsFor - summary.setsAgainst}; de puntenbalans {summary.pointsFor - summary.pointsAgainst >= 0 ? "+" : ""}{summary.pointsFor - summary.pointsAgainst}.</p>
            </Card>
            <div className="team-page-tabs" role="group" aria-label="Tegenstanderanalyse">
              <button type="button" aria-pressed={tab === "overview"} onClick={() => setTab("overview")}>Onderling</button>
              <button type="button" aria-pressed={tab === "comparison"} onClick={() => setTab("comparison")}>Vergelijking</button>
              <button type="button" aria-pressed={tab === "history"} onClick={() => setTab("history")}>Eerdere seizoenen</button>
            </div>

            {tab === "overview" ? (
              <Card><CardHeader description={`${direct.length} wedstrijd${direct.length === 1 ? "" : "en"}`}>Onderlinge duels</CardHeader>
                {direct.length ? <div className="match-list h2h-list">{direct.map((match) => <div key={match.id}><Link to={`/team/${teamId}/wedstrijden/${match.id}`}><MatchScore match={match} teamName={teamName} /></Link>{notesByMatch.get(match.id) ? <p className="match-note"><ClipboardList size={14} /> {notesByMatch.get(match.id)}</p> : null}</div>)}</div> : <PageState type="empty">Nog geen onderlinge wedstrijd dit seizoen.</PageState>}
              </Card>
            ) : null}

            {tab === "comparison" ? comparisons.length ? (
              <div className="table-shell"><table className="table opponent-comparison-table">
                <thead><tr><th>#</th><th>Pos.</th><th>Gemeenschappelijke tegenstander</th><th>{opponent} uitslag</th><th>+/−</th><th>Verloop</th><th>{teamName} uitslag</th><th>+/−</th><th>Verloop</th><th>Sets verschil</th><th>Punten verschil</th></tr></thead>
                <tbody>{comparisons.map((row, index) => <tr key={`${row.opponentMatch.id}-${row.opponent}`}><td className="table-number">{index + 1}</td><td className="table-number">{row.position ?? "–"}</td><td><strong>{row.opponent}</strong></td><td className="table-number">{row.opponentScore}</td><td className="table-number">{signed(row.opponentPointDifference)}</td><td className="mono">{flowLabel(row.opponentMatch, opponent)}</td><td className="table-number">{row.ourScore ?? "–"}</td><td className="table-number">{signed(row.ourPointDifference)}</td><td className="mono">{row.ourMatch ? flowLabel(row.ourMatch, teamName) : "–"}</td><td className="table-number">{signed(row.setDifference)}</td><td className="table-number">{signed(row.pointDifference)}</td></tr>)}</tbody>
                {comparisonTotals.compared ? <tfoot><tr><td colSpan={9}><strong>Totaal over {comparisonTotals.compared} vergelijkingen</strong></td><td className="table-number">{signed(comparisonTotals.sets)}</td><td className="table-number">{signed(comparisonTotals.points)}</td></tr></tfoot> : null}
              </table></div>
            ) : <PageState type="empty">Nog geen gemeenschappelijke tegenstanders met uitslagen.</PageState> : null}

            {tab === "history" && historyMatchesQuery.isLoading ? <PageState type="loading" /> : null}
            {tab === "history" && historyMatchesQuery.isError ? <PageState type="error">De eerdere ontmoetingen konden niet worden geladen.</PageState> : null}
            {tab === "history" && !historyMatchesQuery.isLoading && !historyMatchesQuery.isError ? historicalDirect.length ? (
              <div className="table-shell"><table className="table"><thead><tr><th>Seizoen</th><th>Datum</th><th>Wedstrijd</th><th>Uitslag</th><th>Notitie</th></tr></thead><tbody>{historicalDirect.map((match) => <tr key={match.id}><td>{seasonNames.get(match.season_id) ?? "Onbekend"}</td><td>{formatShortDate(match.match_date)}</td><td>{match.home_team} – {match.away_team}</td><td className="table-number">{match.home_score > 0 || match.away_score > 0 ? `${match.home_score}–${match.away_score}` : "–"}</td><td>{notesByMatch.get(match.id) ?? "–"}</td></tr>)}</tbody></table></div>
            ) : <PageState type="empty">Geen eerdere onderlinge wedstrijden gevonden.</PageState> : null}
          </div>
        </div>
      )}
    </TeamPage>
  );
}
