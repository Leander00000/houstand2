import { useMemo, useState } from "react";
import { Sparkles, Target, Users } from "lucide-react";
import { useParams } from "react-router-dom";
import { MetricCard } from "@/components/MetricCard";
import { TeamPage } from "@/components/TeamPage";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { PageState } from "@/components/ui/PageState";
import { useCompetitionMatches, useLineups, useMemberships, useTeam } from "@/data/queries";
import { computePlayerImpacts, predictMatch, type MatchPrediction } from "@/features/team-insights/predictor";
import "@/features/team-insights/team-insights.css";
import { useSeason } from "@/hooks/useSeason";

export function PredictorPage() {
  const { teamId = "" } = useParams<{ teamId: string }>();
  const { selectedSeasonId } = useSeason();
  const teamQuery = useTeam(teamId, selectedSeasonId);
  const membershipsQuery = useMemberships(teamId, selectedSeasonId);
  const lineupsQuery = useLineups(teamId, selectedSeasonId);
  const [selectedOpponent, setSelectedOpponent] = useState("");
  const [explicitSelection, setExplicitSelection] = useState<Set<string> | null>(null);
  const [prediction, setPrediction] = useState<MatchPrediction | null>(null);
  const setting = teamQuery.data?.team_season_settings?.[0];
  const matchesQuery = useCompetitionMatches(selectedSeasonId, setting?.competition_id ?? null);
  const teamName = setting?.nevobo_team_name ?? teamQuery.data?.name ?? "";
  const matches = useMemo(
    () => matchesQuery.data ?? [],
    [matchesQuery.data],
  );
  const memberships = (membershipsQuery.data ?? []).filter((membership) => membership.status === "active");
  const activePlayerIds = useMemo(() => new Set(memberships.map((membership) => membership.player_id)), [memberships]);
  const selectedPlayerIds = explicitSelection ?? activePlayerIds;
  const opponents = [...new Set(matches.flatMap((match) => [match.home_team, match.away_team]).filter((name) => name !== teamName))].sort((a, b) => a.localeCompare(b, "nl"));
  const opponent = opponents.includes(selectedOpponent) ? selectedOpponent : opponents[0] ?? "";
  const impacts = useMemo(
    () => computePlayerImpacts(memberships, matches, lineupsQuery.data ?? [], teamName, teamId),
    [lineupsQuery.data, matches, memberships, teamId, teamName],
  );

  if (teamQuery.isLoading || matchesQuery.isLoading || membershipsQuery.isLoading || lineupsQuery.isLoading) {
    return <TeamPage title="Wedstrijdvoorspeller"><PageState type="loading" /></TeamPage>;
  }
  if (teamQuery.isError || matchesQuery.isError || membershipsQuery.isError || lineupsQuery.isError || !teamQuery.data) {
    return <TeamPage title="Wedstrijdvoorspeller"><PageState type="error">De voorspeller kon niet worden geladen.</PageState></TeamPage>;
  }

  const updateOpponent = (value: string) => {
    setSelectedOpponent(value);
    setPrediction(null);
  };
  const togglePlayer = (playerId: string) => {
    const next = new Set(selectedPlayerIds);
    if (next.has(playerId)) next.delete(playerId); else next.add(playerId);
    setExplicitSelection(next);
    setPrediction(null);
  };
  const calculate = () => setPrediction(predictMatch({
    opponent,
    selectedPlayerIds,
    memberships,
    matches,
    impacts,
    teamName,
    teamId,
    setCount: setting?.set_count ?? 4,
  }));

  return (
    <TeamPage title="Wedstrijdvoorspeller" description={`Simuleer ${teamQuery.data.name} op basis van vorm, tegenstander en opstellingsimpact.`}>
      {!opponents.length ? <PageState type="empty">Geen tegenstanders gevonden in deze poule.</PageState> : (
        <div className="predictor-layout">
          <div className="section-stack">
            <Card><CardHeader><Target size={17} /> Tegenstander</CardHeader>
              <label className="label" htmlFor="predictor-opponent">Kies een ploeg</label>
              <select id="predictor-opponent" className="select" value={opponent} onChange={(event) => updateOpponent(event.target.value)}>{opponents.map((name) => <option key={name} value={name}>{name}</option>)}</select>
            </Card>
            <Card><CardHeader action={<div className="compact-actions"><Button variant="ghost" size="small" onClick={() => { setExplicitSelection(new Set(activePlayerIds)); setPrediction(null); }}>Alles</Button><Button variant="ghost" size="small" onClick={() => { setExplicitSelection(new Set()); setPrediction(null); }}>Geen</Button></div>}><Users size={17} /> Spelers ({selectedPlayerIds.size}/{memberships.length})</CardHeader>
              <div className="predictor-player-list">{memberships.map((membership) => {
                const selected = selectedPlayerIds.has(membership.player_id);
                const impact = impacts[membership.player_id];
                return <button key={membership.id} type="button" aria-pressed={selected} onClick={() => togglePlayer(membership.player_id)}><span className="predictor-check">{selected ? "✓" : ""}</span><strong>#{membership.shirt_number} {membership.players?.first_name}</strong><small>{impact?.setsPlayed ? `${impact.pointDelta >= 0 ? "+" : ""}${impact.pointDelta.toFixed(1)} pt/set · ${impact.setsPlayed} sets` : "Nog geen vergelijkbare opstellingsdata"}</small></button>;
              })}</div>
            </Card>
            <Button disabled={!opponent} onClick={calculate}><Sparkles size={18} /> Voorspel resultaat</Button>
          </div>

          <div className="section-stack">
            {!prediction ? <Card className="predictor-empty"><Target size={46} /><p>Selecteer een tegenstander en spelers, en tik op <strong>Voorspel resultaat</strong>.</p></Card> : (
              <>
                <div className="metric-grid predictor-metrics">
                  <MetricCard label="Winstkans" value={`${prediction.winProbability}%`} tone={prediction.winProbability >= 55 ? "success" : prediction.winProbability < 45 ? "danger" : "warning"} />
                  <MetricCard label="Verwachte setscore" value={prediction.expectedScore} />
                  <MetricCard label="Puntverschil" value={`${prediction.expectedPointDifference > 0 ? "+" : ""}${prediction.expectedPointDifference}`} tone={prediction.expectedPointDifference >= 0 ? "success" : "danger"} />
                  <MetricCard label="Vertrouwen" value={prediction.confidence} tone={prediction.confidence === "hoog" ? "success" : prediction.confidence === "gemiddeld" ? "warning" : "danger"} />
                </div>
                <Card><CardHeader description={`Onderling: ${prediction.history.wins}W · ${prediction.history.draws}G · ${prediction.history.losses}V`}>Factoren</CardHeader>
                  <div className="prediction-factors">{prediction.factors.map((factor) => <div key={factor.label}><span><strong>{factor.label}</strong><small>{factor.description}</small></span><b className={`diff-${factor.value > 0 ? "positive" : factor.value < 0 ? "negative" : "neutral"}`}>{factor.value > 0 ? "+" : ""}{factor.value}</b></div>)}</div>
                  <p className="table-help">Deze voorspelling is een indicatie op basis van beschikbare data, geen garantie.</p>
                </Card>
              </>
            )}
          </div>
        </div>
      )}
    </TeamPage>
  );
}
