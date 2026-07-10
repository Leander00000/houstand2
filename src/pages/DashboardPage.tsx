import { useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, CheckCircle2, RefreshCw, Trophy, Users } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { MatchScore } from "@/components/MatchScore";
import { MetricCard } from "@/components/MetricCard";
import { TeamPage } from "@/components/TeamPage";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { PageState } from "@/components/ui/PageState";
import { useCompetitionMatches, useMemberships, usePresence, useTeam, useTeamMatches } from "@/data/queries";
import { buildTeamSeasonSummary, hasRecordedResult } from "@/features/team-insights/matchMetrics";
import { ReadinessBadge } from "@/features/team-insights/ReadinessBadge";
import { computeMatchReadiness } from "@/features/team-insights/readiness";
import { buildDetailedStandings } from "@/features/team-insights/standings";
import "@/features/team-insights/team-insights.css";
import { useSeason } from "@/hooks/useSeason";
import { todayInAmsterdam } from "@/lib/dates";
import { requireSupabase } from "@/lib/supabase";

function streakText(result: "W" | "G" | "V", length: number): string {
  const label = result === "W" ? "winst" : result === "G" ? "gelijk" : "verlies";
  return `${length}× ${label}`;
}

export function DashboardPage() {
  const { teamId = "" } = useParams<{ teamId: string }>();
  const { selectedSeasonId, selectedSeason } = useSeason();
  const teamQuery = useTeam(teamId, selectedSeasonId);
  const setting = teamQuery.data?.team_season_settings?.[0];
  const matchesQuery = useTeamMatches(teamId, selectedSeasonId);
  const poolMatchesQuery = useCompetitionMatches(selectedSeasonId, setting?.competition_id ?? null);
  const membershipsQuery = useMemberships(teamId, selectedSeasonId);
  const presenceQuery = usePresence(teamId, selectedSeasonId);
  const queryClient = useQueryClient();
  const teamName = setting?.nevobo_team_name ?? teamQuery.data?.name ?? "";
  const matches = useMemo(() => matchesQuery.data ?? [], [matchesQuery.data]);
  const summary = useMemo(
    () => buildTeamSeasonSummary(matches, teamName, teamId),
    [matches, teamId, teamName],
  );
  const poolMatches = useMemo(
    () => poolMatchesQuery.data ?? [],
    [poolMatchesQuery.data],
  );
  const standings = useMemo(
    () => buildDetailedStandings(poolMatches, setting?.set_count ?? 4),
    [poolMatches, setting?.set_count],
  );
  const today = todayInAmsterdam();
  const upcoming = matches.filter((match) => match.match_date >= today && !hasRecordedResult(match));
  const nextMatch = upcoming[0] ?? null;
  const played = matches.filter(hasRecordedResult).sort((a, b) => a.match_date.localeCompare(b.match_date));
  const recent = [...played].reverse().slice(0, 5);
  const ownStanding = standings.find((row) => row.team === teamName);
  const miniStandings = standings.length > 5 && ownStanding && ownStanding.position > 5
    ? [...standings.slice(0, 5), ownStanding]
    : standings.slice(0, 6);
  const nextPresence = nextMatch
    ? (presenceQuery.data ?? []).filter((row) => row.match_id === nextMatch.id)
    : [];
  const readiness = nextMatch && setting
    ? computeMatchReadiness(membershipsQuery.data ?? [], nextPresence, {
        playingSystem: setting.playing_system,
        hasLibero: setting.has_libero,
        minFemale: setting.min_female,
        teamNames: [teamQuery.data?.name, setting.nevobo_team_name],
      }, nextMatch.match_date)
    : null;

  const syncMutation = useMutation({
    mutationFn: async () => {
      if (!selectedSeasonId) throw new Error("Kies eerst een seizoen.");
      const { data, error } = await requireSupabase().functions.invoke("nevobo-sync", {
        body: {
          action: "sync",
          teamId,
          seasonId: selectedSeasonId,
          sourceUrl: setting?.competitions?.source_url,
          nevoboTeamName: teamName,
          setCount: setting?.set_count,
        },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error as string);
      return data;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["matches"] });
      toast.success("Wedstrijden zijn bijgewerkt.");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Synchroniseren is mislukt."),
  });

  if (teamQuery.isLoading || matchesQuery.isLoading || membershipsQuery.isLoading || presenceQuery.isLoading) {
    return <TeamPage title="Dashboard"><PageState type="loading" /></TeamPage>;
  }
  if (teamQuery.isError || matchesQuery.isError || !teamQuery.data) {
    return <TeamPage title="Dashboard"><PageState type="error">Het teamdashboard kon niet worden geladen.</PageState></TeamPage>;
  }

  const canSync = selectedSeason?.status === "active" && setting?.sync_enabled && Boolean(setting.competitions?.source_url) && Boolean(teamName);
  const pointDifference = summary.pointsFor - summary.pointsAgainst;
  return (
    <TeamPage
      title="Dashboard"
      eyebrow={teamQuery.data.name}
      description={`Seizoensoverzicht ${selectedSeason?.name ?? ""}`}
      actions={(
        <Button
          variant="secondary"
          size="small"
          disabled={!canSync || syncMutation.isPending}
          title={!canSync ? "Synchroniseren kan alleen voor een actief seizoen met synchronisatie ingeschakeld." : undefined}
          onClick={() => syncMutation.mutate()}
        >
          <RefreshCw size={15} className={syncMutation.isPending ? "spin-icon" : undefined} />
          {syncMutation.isPending ? "Bezig…" : "Synchroniseren"}
        </Button>
      )}
    >
      <Card className="dashboard-results">
        <CardHeader action={summary.form.length ? (
          <div className="form-strip" aria-label={`Vorm: ${summary.form.join(", ")}`}>
            {summary.form.map((result, index) => <span key={`${index}-${result}`} className={`form-result form-result--${result.toLowerCase()}`}>{result}</span>)}
          </div>
        ) : undefined}>Resultaten</CardHeader>
        <div className="metric-grid">
          <MetricCard label="Winst · Gelijk · Verlies" value={`${summary.wins} · ${summary.draws} · ${summary.losses}`} />
          <MetricCard label="Winstpercentage" value={summary.played ? `${Math.round((summary.wins / summary.played) * 100)}%` : "–"} />
          <MetricCard label="Sets voor · tegen" value={`${summary.setsFor} · ${summary.setsAgainst}`} />
          <MetricCard label="Puntenbalans" value={summary.pointsFor || summary.pointsAgainst ? `${summary.pointsFor} · ${summary.pointsAgainst}` : "–"} tone={pointDifference >= 0 ? "success" : "danger"} />
        </div>
        <div className="result-highlights">
          <div><Trophy size={16} /><span>Reeks</span><strong>{summary.streak ? streakText(summary.streak.result, summary.streak.length) : "–"}</strong></div>
          <div><CheckCircle2 size={16} /><span>Beste wedstrijd</span><strong>{summary.bestMatch ? `${summary.bestMatch.score} vs ${summary.bestMatch.opponent} (${summary.bestMatch.difference >= 0 ? "+" : ""}${summary.bestMatch.difference})` : "–"}</strong></div>
          <div><AlertTriangle size={16} /><span>Zwaarste wedstrijd</span><strong>{summary.worstMatch ? `${summary.worstMatch.score} vs ${summary.worstMatch.opponent} (${summary.worstMatch.difference})` : "–"}</strong></div>
        </div>
      </Card>

      <Card className="dashboard-standings">
        <CardHeader action={<Link className="button button--ghost button--small" to={`/team/${teamId}/stand`}>Volledige stand</Link>} description={setting?.competitions?.name ?? "Poule"}>Stand</CardHeader>
        {miniStandings.length ? (
          <div className="mini-standings">
            {miniStandings.map((row, index) => (
              <div key={row.team} className={row.team === teamName ? "mini-standings__own" : undefined}>
                {index === 5 && row.position > 6 ? <span aria-hidden="true">…</span> : <span className="mono">{row.position}</span>}
                <span>{row.team}</span><strong className="mono">{row.points} pt</strong>
              </div>
            ))}
          </div>
        ) : <PageState type="empty">Nog geen uitslagen voor de stand.</PageState>}
      </Card>

      <div className="split-layout dashboard-lower">
        <Card>
          <CardHeader action={<Link className="button button--ghost button--small" to={`/team/${teamId}/aanwezigheid`}>Aanwezigheid</Link>}>Volgende wedstrijd</CardHeader>
          {nextMatch ? (
            <div className="section-stack">
              <Link to={`/team/${teamId}/wedstrijden/${nextMatch.id}`}><MatchScore match={nextMatch} teamName={teamName} /></Link>
              {readiness ? (
                <div className="readiness-summary">
                  <div><Users size={17} /><strong>{readiness.current.playerCount} aanwezig</strong><span>{readiness.openCount} open</span><ReadinessBadge status={readiness.status} /></div>
                  {(readiness.status === "problem" ? readiness.possible.issues : readiness.current.issues).length ? (
                    <p>{(readiness.status === "problem" ? readiness.possible.issues : readiness.current.issues).join(" · ")}</p>
                  ) : <p>De minimale bezetting en rollen zijn beschikbaar.</p>}
                </div>
              ) : null}
              {ownStanding ? <p className="muted"><Trophy size={14} /> {ownStanding.position}e plaats · {ownStanding.points} punten</p> : null}
            </div>
          ) : <PageState type="empty">Geen komende wedstrijd gepland.</PageState>}
        </Card>
        <Card>
          <CardHeader action={<Link className="button button--ghost button--small" to={`/team/${teamId}/wedstrijden`}>Alles bekijken</Link>}>Recente resultaten</CardHeader>
          {recent.length ? <div className="match-list">{recent.map((match) => <Link key={match.id} to={`/team/${teamId}/wedstrijden/${match.id}`}><MatchScore match={match} teamName={teamName} /></Link>)}</div> : <PageState type="empty">Nog geen uitslagen.</PageState>}
          <Link className="button button--secondary dashboard-stand-link" to={`/team/${teamId}/stand`}><CalendarDays size={16} /> Naar de stand</Link>
        </Card>
      </div>
    </TeamPage>
  );
}
