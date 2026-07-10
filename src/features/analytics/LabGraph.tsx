import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { Button } from "@/components/ui/Button";
import { ChartFrame } from "@/features/analytics/ChartFrame";
import { EmptyGraphCard } from "@/features/analytics/EmptyGraphCard";
import { GraphCard } from "@/features/analytics/GraphCard";
import { buildLabData } from "@/features/analytics/lab-data";
import type { AnalyticsGraphKey } from "@/features/analytics/registry";
import type { AnalyticsContext } from "@/features/analytics/types";
import { ownMatchScore, percent, played } from "@/features/analytics/match-utils";

const axisTick = { fontSize: 11, fill: "#94a3b8" } as const;
const gridStroke = "rgba(148, 163, 184, 0.16)";
const tooltipStyle = {
  background: "#0d1320",
  border: "1px solid rgba(148, 163, 184, 0.28)",
  borderRadius: 10,
  fontSize: 12,
};

type LineupSort = "sets" | "win_desc" | "win_asc" | "wins" | "losses" | "player" | "opponent";

interface LabGraphProps {
  graphKey: AnalyticsGraphKey;
  context: AnalyticsContext;
}

export function LabGraph({ graphKey, context }: LabGraphProps) {
  const data = useMemo(() => buildLabData(context), [context]);
  const [lineupSort, setLineupSort] = useState<LineupSort>("sets");
  const [lineupPlayer, setLineupPlayer] = useState("all");
  const [lineupOpponent, setLineupOpponent] = useState("all");
  const [excludedImpactPlayers, setExcludedImpactPlayers] = useState<Set<string>>(new Set());
  const [predictionOpponent, setPredictionOpponent] = useState("");
  const [predictionPlayers, setPredictionPlayers] = useState<Set<string>>(new Set());

  const lineupPlayers = useMemo(() => {
    const rows = new Map<string, string>();
    data.lineups.forEach((lineup) => lineup.members.forEach((member) => rows.set(member.playerId, member.name)));
    return [...rows.entries()].map(([id, name]) => ({ id, name })).sort((left, right) => left.name.localeCompare(right.name, "nl"));
  }, [data.lineups]);
  const lineupOpponents = useMemo(
    () => [...new Set(data.lineups.flatMap((lineup) => lineup.sets.map((set) => set.opponent)))].sort((left, right) => left.localeCompare(right, "nl")),
    [data.lineups],
  );
  const activeLineupPlayer = lineupPlayers.some((player) => player.id === lineupPlayer) ? lineupPlayer : "all";
  const activeLineupOpponent = lineupOpponents.includes(lineupOpponent) ? lineupOpponent : "all";
  const visibleLineups = useMemo(() => {
    let rows = data.lineups;
    if (activeLineupPlayer !== "all") rows = rows.filter((lineup) => lineup.members.some((member) => member.playerId === activeLineupPlayer));
    if (activeLineupOpponent !== "all") {
      rows = rows.flatMap((lineup) => {
        const sets = lineup.sets.filter((set) => set.opponent === activeLineupOpponent);
        return sets.length ? [{ ...lineup, sets, total: sets.length, wins: sets.filter((set) => set.won).length }] : [];
      });
    }
    return [...rows].sort((left, right) => {
      if (lineupSort === "win_desc") return right.wins / right.total - left.wins / left.total || right.total - left.total;
      if (lineupSort === "win_asc") return left.wins / left.total - right.wins / right.total || right.total - left.total;
      if (lineupSort === "wins") return right.wins - left.wins || right.total - left.total;
      if (lineupSort === "losses") return right.total - right.wins - (left.total - left.wins) || right.total - left.total;
      if (lineupSort === "player") return (left.members[0]?.name ?? "").localeCompare(right.members[0]?.name ?? "", "nl");
      if (lineupSort === "opponent") return (left.sets[0]?.opponent ?? "").localeCompare(right.sets[0]?.opponent ?? "", "nl");
      return right.total - left.total || right.wins / right.total - left.wins / left.total;
    });
  }, [activeLineupOpponent, activeLineupPlayer, data.lineups, lineupSort]);

  const impactPlayers = data.playerImpact.filter((player) => !excludedImpactPlayers.has(player.id));
  const chosenOpponent = predictionOpponent && data.opponents.includes(predictionOpponent)
    ? predictionOpponent
    : data.opponents[0] ?? "";
  const teamPoolMatches = context.poolMatches.filter(
    (match) => played(match) && (match.home_team === context.teamName || match.away_team === context.teamName),
  );
  const opponentPoolMatches = context.poolMatches.filter(
    (match) => played(match) && (match.home_team === chosenOpponent || match.away_team === chosenOpponent),
  );
  const winRate = (matches: typeof context.poolMatches, teamName: string) =>
    matches.length
      ? matches.filter((match) => {
        const [own, opponent] = ownMatchScore(match, teamName);
        return own > opponent;
      }).length / matches.length
      : 0.5;
  const teamRate = winRate(teamPoolMatches, context.teamName);
  const opponentRate = winRate(opponentPoolMatches, chosenOpponent);
  const validPredictionPlayerCount = context.players.filter((player) => predictionPlayers.has(player.id)).length;
  const availability = Math.min(validPredictionPlayerCount / 8, 1);
  const prediction = Math.round(Math.max(10, Math.min(90, 50 + (teamRate - opponentRate) * 45 + (availability - 0.75) * 20)));

  if (graphKey === "primary_position_coverage") {
    if (!data.primaryCoverage.length) return <EmptyGraphCard title="Primaire-positie dekking" description="Per positie: hoe vaak speelt iemand op een primaire rol?" />;
    return (
      <GraphCard title="Primaire-positie dekking" description="Per positie: welk percentage wordt bezet door iemand met die rol als primaire positie?">
        <ChartFrame label="Horizontaal diagram met primaire positiedekking">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.primaryCoverage} layout="vertical" margin={{ left: 18, right: 24 }}>
              <CartesianGrid stroke={gridStroke} />
              <XAxis type="number" domain={[0, 100]} tick={axisTick} unit="%" />
              <YAxis type="category" dataKey="label" width={90} tick={axisTick} />
              <ReferenceLine x={50} stroke="#94a3b8" strokeDasharray="4 4" />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="rate" name="Primair" radius={[0, 4, 4, 0]}>
                {data.primaryCoverage.map((row) => <Cell key={row.role} fill={row.rate >= 75 ? "#22c55e" : row.rate >= 50 ? "#f59e0b" : "#ef4444"} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      </GraphCard>
    );
  }

  if (graphKey === "position_winrate_role") {
    if (!data.roleWinRates.length) return <EmptyGraphCard title="Setwinst per positie & rol-type" description="Setwinst als primaire rol, backup-rol of uit rol." />;
    return (
      <GraphCard title="Setwinst per positie & rol-type" description="Per positie: setwinst als primaire rol, als backup-rol of buiten de opgegeven rollen.">
        <ChartFrame label="Gegroepeerd diagram met setwinst per roltype">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.roleWinRates}>
              <CartesianGrid stroke={gridStroke} />
              <XAxis dataKey="label" tick={axisTick} />
              <YAxis domain={[0, 100]} tick={axisTick} unit="%" />
              <ReferenceLine y={50} stroke="#94a3b8" strokeDasharray="4 4" />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend />
              <Bar dataKey="primary" name="Primair" fill="#22c55e" radius={[3, 3, 0, 0]} />
              <Bar dataKey="backup" name="Backup" fill="#f59e0b" radius={[3, 3, 0, 0]} />
              <Bar dataKey="out" name="Uit rol" fill="#ef4444" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      </GraphCard>
    );
  }

  if (graphKey === "playtime_utilization") {
    if (!data.playtime.length) return <EmptyGraphCard title="Speeltijd-verdeling" description="Gespeelde sets tegenover het verwachte eerlijke aandeel." />;
    return (
      <GraphCard title="Speeltijd-verdeling" description={`Gespeelde sets tegenover het verwachte aandeel op basis van aanwezigheid en minimaal ${context.minFemale} vrouwen. 100% = verwachting.`}>
        <ChartFrame label="Staafdiagram met speeltijdverdeling" minWidth={Math.max(540, data.playtime.length * 58)} height={310}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.playtime} margin={{ bottom: 32 }}>
              <CartesianGrid stroke={gridStroke} />
              <XAxis dataKey="name" tick={axisTick} interval={0} angle={-30} textAnchor="end" height={56} />
              <YAxis tick={axisTick} unit="%" />
              <ReferenceLine y={100} stroke="#94a3b8" strokeDasharray="4 4" />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="ratio" name="Benutting" radius={[4, 4, 0, 0]}>
                {data.playtime.map((row) => <Cell key={row.id} fill={row.ratio > 110 ? "#ef4444" : row.ratio < 90 ? "#38bdf8" : "#22c55e"} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      </GraphCard>
    );
  }

  if (graphKey === "momentum") {
    if (!data.momentum.length) return <EmptyGraphCard title="Momentum Curve" description="Cumulatief puntenverschil over gespeelde wedstrijden." />;
    return (
      <GraphCard title="Momentum Curve" description="Cumulatief puntenverschil; een stijgende lijn betekent dat het team puntenmarge opbouwt.">
        <ChartFrame label="Gebiedsdiagram met cumulatief puntenverschil">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={data.momentum}>
              <defs><linearGradient id="momentum-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#f97316" stopOpacity={0.35} /><stop offset="95%" stopColor="#f97316" stopOpacity={0} /></linearGradient></defs>
              <CartesianGrid stroke={gridStroke} />
              <XAxis dataKey="match" tick={axisTick} />
              <YAxis tick={axisTick} />
              <ReferenceLine y={0} stroke="#94a3b8" />
              <Tooltip contentStyle={tooltipStyle} />
              <Area dataKey="balance" name="Cumulatief verschil" stroke="#f97316" fill="url(#momentum-fill)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartFrame>
      </GraphCard>
    );
  }

  if (graphKey === "consecutive_sets") {
    if (!data.consecutiveSets.length) return <EmptyGraphCard title="Twee sets achter elkaar vs setje rust" description="Setwinst per speler na doorspelen of na rust." />;
    return (
      <GraphCard title="Twee sets achter elkaar vs setje rust" description="Setwinst per speler: ook in de vorige set gespeeld tegenover een set rust gehad.">
        <div className="table-shell">
          <table className="table">
            <thead><tr><th>Speler</th><th>Back-to-back</th><th>Na rust</th><th>Verschil</th></tr></thead>
            <tbody>{data.consecutiveSets.map((row) => (
              <tr key={row.id}>
                <td><strong>{row.name}</strong></td>
                <td className="table-number">{row.backRate === null ? "–" : `${row.backRate}% (${row.backTotal})`}</td>
                <td className="table-number">{row.restRate === null ? "–" : `${row.restRate}% (${row.restTotal})`}</td>
                <td className="table-number"><strong>{row.delta === null ? "–" : `${row.delta > 0 ? "+" : ""}${row.delta}%`}</strong></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </GraphCard>
    );
  }

  if (graphKey === "time_performance") {
    if (!data.timePerformance.length) return <EmptyGraphCard title="Prestatie per Tijdstip" description="Resultaten gegroepeerd op aanvangstijd." />;
    return (
      <GraphCard title="Prestatie per Tijdstip" description="Score per aanvangstijd: winst = 3, gelijk = 1, verlies = 0.">
        <ChartFrame label="Staafdiagram met prestaties per tijdstip">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.timePerformance}>
              <CartesianGrid stroke={gridStroke} />
              <XAxis dataKey="time" tick={axisTick} />
              <YAxis domain={[0, 100]} tick={axisTick} unit="%" />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="score" name="Prestatiescore" fill="#f97316" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      </GraphCard>
    );
  }

  if (graphKey === "home_away") {
    return (
      <GraphCard title="Thuis vs Uit Prestatie" description="Winratio zonder gelijke spelen en gemiddeld puntenverschil per wedstrijd.">
        <div className="metric-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))" }}>
          {data.homeAway.map((row) => (
            <div key={row.name} className="glass-card" style={{ padding: 16 }}>
              <span className="metric-label">{row.name}</span>
              <strong className="metric-value">{row.winRate}%</strong>
              <span className="muted">{row.wins}W · {row.draws}G · {row.losses}V · gem. {row.averageDifference > 0 ? "+" : ""}{row.averageDifference} pt</span>
            </div>
          ))}
        </div>
      </GraphCard>
    );
  }

  if (graphKey === "chemistry") {
    if (!data.chemistryPlayers.length) return <EmptyGraphCard title="Speler Chemie Matrix" description="Setwinst wanneer twee spelers samen in het veld staan." />;
    const findCell = (firstId: string, secondId: string) => data.chemistry.find((cell) => cell.firstId === firstId && cell.secondId === secondId);
    return (
      <GraphCard title="Speler Chemie Matrix" description="Setwinst wanneer twee spelers samen spelen. Groen is hoger; een fellere kleur betekent meer gezamenlijke sets.">
        <div className="table-shell">
          <table className="table" style={{ minWidth: Math.max(680, data.chemistryPlayers.length * 76) }}>
            <thead><tr><th>Speler</th>{data.chemistryPlayers.map((player) => <th key={player.id}>{player.name.split(" ")[0]}</th>)}</tr></thead>
            <tbody>{data.chemistryPlayers.map((first) => (
              <tr key={first.id}>
                <td><strong>{first.name.split(" ")[0]}</strong></td>
                {data.chemistryPlayers.map((second) => {
                  const cell = findCell(first.id, second.id);
                  if (first.id === second.id) return <td key={second.id} aria-label="Zelfde speler" style={{ background: "rgba(148,163,184,.08)" }}>–</td>;
                  const opacity = cell?.played ? Math.min(0.9, 0.25 + cell.played * 0.06) : 0.06;
                  const hue = cell?.played ? Math.round((cell.rate / 100) * 120) : 0;
                  return (
                    <td key={second.id} className="table-number" title={cell?.played ? `${first.name} en ${second.name}: ${cell.won}/${cell.played} sets gewonnen` : "Nog niet samen gespeeld"} style={{ background: `hsla(${hue}, 70%, 38%, ${opacity})`, textAlign: "center" }}>
                      {cell?.played ? `${cell.rate}%` : "–"}
                    </td>
                  );
                })}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </GraphCard>
    );
  }

  if (graphKey === "lineup_analysis") {
    if (!data.lineups.length) return <EmptyGraphCard title="Opstelling-analyse" description="Unieke opstellingen en hun setresultaten." />;
    return (
      <GraphCard title="Opstelling-analyse" description="Unieke opstellingen op basis van speler en rol, met setresultaten en huidige positie van de tegenstander.">
        <div className="filter-row">
          <label style={{ flex: "1 1 180px" }}><span className="sr-only">Sorteer opstellingen</span><select className="select" value={lineupSort} onChange={(event) => setLineupSort(event.target.value as LineupSort)}>
            <option value="sets">Meeste sets</option><option value="win_desc">Win% hoog–laag</option><option value="win_asc">Win% laag–hoog</option><option value="wins">Meeste winst</option><option value="losses">Meeste verlies</option><option value="player">Speler A–Z</option><option value="opponent">Tegenstander A–Z</option>
          </select></label>
          <label style={{ flex: "1 1 180px" }}><span className="sr-only">Filter op speler</span><select className="select" value={activeLineupPlayer} onChange={(event) => setLineupPlayer(event.target.value)}><option value="all">Alle spelers</option>{lineupPlayers.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}</select></label>
          <label style={{ flex: "1 1 180px" }}><span className="sr-only">Filter op tegenstander</span><select className="select" value={activeLineupOpponent} onChange={(event) => setLineupOpponent(event.target.value)}><option value="all">Alle tegenstanders</option>{lineupOpponents.map((opponent) => <option key={opponent} value={opponent}>{opponent}</option>)}</select></label>
        </div>
        <div className="section-stack">
          {visibleLineups.map((lineup) => (
            <div key={lineup.key} className="glass-card" style={{ padding: 14 }}>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {lineup.members.map((member) => <span key={`${member.playerId}:${member.role}`} className="badge"><span className="mono" style={{ color: "var(--primary)" }}>{member.role}</span> {member.name}</span>)}
              </div>
              <p className="mono" style={{ margin: "12px 0 8px" }}><strong>{lineup.wins}/{lineup.total}</strong> ({percent(lineup.wins, lineup.total)}%)</p>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                {[...lineup.sets].sort((left, right) => left.date.localeCompare(right.date)).map((set) => <span key={`${set.matchId}:${set.setNumber}`} className={`badge badge--${set.won ? "win" : "loss"}`} title={`${set.opponent} · set ${set.setNumber} · ${set.ownPoints}–${set.opponentPoints}`}>{set.won ? "W" : "V"}{data.standings.get(set.opponent) ? ` #${data.standings.get(set.opponent)}` : ""}</span>)}
              </div>
            </div>
          ))}
        </div>
      </GraphCard>
    );
  }

  if (graphKey === "player_impact") {
    if (!data.playerImpact.length) return <EmptyGraphCard title="Speler-impact correlatie" description="Teamprestatie met en zonder iedere speler." />;
    return (
      <GraphCard title="Speler-impact correlatie" description="Verschil in gemiddeld puntensaldo en setwinst met tegenover zonder een speler. Dit is correlatie, geen bewezen oorzaak.">
        <div className="player-toggle-grid" style={{ marginBottom: 14 }}>
          {data.playerImpact.map((player) => {
            const visible = !excludedImpactPlayers.has(player.id);
            return <Button key={player.id} variant={visible ? "primary" : "secondary"} aria-pressed={visible} onClick={() => setExcludedImpactPlayers((current) => { const next = new Set(current); if (visible) next.add(player.id); else next.delete(player.id); return next; })}>{player.name}</Button>;
          })}
        </div>
        {impactPlayers.length ? (
          <ChartFrame label="Spreidingsdiagram met spelerimpact" height={330}>
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ right: 22, bottom: 18 }}>
                <CartesianGrid stroke={gridStroke} />
                <XAxis type="number" dataKey="pointsDelta" name="Puntensaldo" tick={axisTick} />
                <YAxis type="number" dataKey="winRateDelta" name="Delta winst%" tick={axisTick} unit="%" />
                <ZAxis type="number" dataKey="setsPlayed" range={[150, 900]} />
                <ReferenceLine x={0} stroke="#94a3b8" /><ReferenceLine y={0} stroke="#94a3b8" />
                <Tooltip contentStyle={tooltipStyle} />
                <Scatter data={impactPlayers} name="Spelers">
                  {impactPlayers.map((player, index) => <Cell key={player.id} fill={["#f97316", "#38bdf8", "#22c55e", "#a78bfa", "#f59e0b"][index % 5]} />)}
                </Scatter>
              </ScatterChart>
            </ResponsiveContainer>
          </ChartFrame>
        ) : <p className="muted">Selecteer minimaal één speler.</p>}
      </GraphCard>
    );
  }

  if (graphKey === "voorspeller") {
    if (!data.opponents.length) return <EmptyGraphCard title="Wedstrijdvoorspeller" description="Indicatie op basis van vorm, tegenstander en beschikbare spelers." />;
    const expected = prediction >= 65 ? "3–1" : prediction >= 50 ? "3–2" : prediction >= 35 ? "2–3" : "1–3";
    return (
      <GraphCard title="Wedstrijdvoorspeller" description="Een indicatie op basis van vorm, tegenstander en beschikbare spelers; geen garantie.">
        <div className="split-layout">
          <div>
            <label className="label" htmlFor="lab-opponent">Tegenstander</label>
            <select id="lab-opponent" className="select" value={chosenOpponent} onChange={(event) => setPredictionOpponent(event.target.value)}>{data.opponents.map((opponent) => <option key={opponent} value={opponent}>{opponent}</option>)}</select>
            <span className="label" style={{ marginTop: 16 }}>Beschikbare spelers ({validPredictionPlayerCount}/{context.players.length})</span>
            <div className="player-toggle-grid">{context.players.map((player) => {
              const selected = predictionPlayers.has(player.id);
              return <Button key={player.id} variant={selected ? "primary" : "secondary"} aria-pressed={selected} onClick={() => setPredictionPlayers((current) => { const next = new Set(current); if (selected) next.delete(player.id); else next.add(player.id); return next; })}>#{player.shirtNumber} {player.name.split(" ")[0]}</Button>;
            })}</div>
          </div>
          <div className="section-stack">
            <div className="metric-grid" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
              <div className="glass-card metric-card"><span className="metric-label">Winstkans</span><strong className="metric-value">{prediction}%</strong></div>
              <div className="glass-card metric-card"><span className="metric-label">Verwachte uitslag</span><strong className="metric-value">{expected}</strong></div>
            </div>
            <div className="glass-card" style={{ padding: 14 }}><p>Eigen vorm: <strong>{Math.round(teamRate * 100)}%</strong></p><p>Vorm tegenstander: <strong>{Math.round(opponentRate * 100)}%</strong></p><p>Beschikbaarheid: <strong>{Math.round(availability * 100)}%</strong></p></div>
          </div>
        </div>
      </GraphCard>
    );
  }

  return null;
}
