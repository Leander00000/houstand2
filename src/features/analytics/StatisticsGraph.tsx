import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  LabelList,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { ChartFrame } from "@/features/analytics/ChartFrame";
import { EmptyGraphCard } from "@/features/analytics/EmptyGraphCard";
import { GraphCard } from "@/features/analytics/GraphCard";
import type { AnalyticsGraphKey } from "@/features/analytics/registry";
import { buildStatisticsData } from "@/features/analytics/statistics-data";
import type { AnalyticsContext } from "@/features/analytics/types";

const axisTick = { fontSize: 11, fill: "#94a3b8" } as const;
const gridStroke = "rgba(148, 163, 184, 0.16)";
const tooltipStyle = {
  background: "#0d1320",
  border: "1px solid rgba(148, 163, 184, 0.28)",
  borderRadius: 10,
  fontSize: 12,
};

interface StatisticsGraphProps {
  graphKey: AnalyticsGraphKey;
  context: AnalyticsContext;
}

export function StatisticsGraph({ graphKey, context }: StatisticsGraphProps) {
  const data = buildStatisticsData(context);

  if (graphKey === "match_results") {
    if (data.matchResults.every((row) => row.count === 0)) {
      return <EmptyGraphCard title="Wedstrijdresultaten (W/G/L)" description="Totaal gewonnen, gelijkgespeeld en verloren." />;
    }
    return (
      <GraphCard title="Wedstrijdresultaten (W/G/L)" description="Totaal aantal gewonnen, gelijke en verloren wedstrijden.">
        <ChartFrame label="Staafdiagram met wedstrijdresultaten">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.matchResults} barCategoryGap="30%">
              <CartesianGrid stroke={gridStroke} vertical={false} />
              <XAxis dataKey="name" tick={axisTick} tickLine={false} />
              <YAxis allowDecimals={false} tick={axisTick} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="count" name="Aantal" radius={[5, 5, 0, 0]}>
                {data.matchResults.map((row) => <Cell key={row.name} fill={row.fill} />)}
                <LabelList dataKey="count" position="center" fill="#fff" fontWeight={700} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      </GraphCard>
    );
  }

  if (graphKey === "scenario") {
    const scenario = data.scenario;
    const maximum = Math.max(scenario.best, 1);
    const width = Math.max(2, ((scenario.best - scenario.worst) / maximum) * 100);
    return (
      <GraphCard
        title="Eindstand-scenario"
        description={scenario.remaining ? `${scenario.played} gespeeld en ${scenario.remaining} resterend.` : `Seizoen afgelopen na ${scenario.played} wedstrijden.`}
        action={<strong className="mono">{scenario.current} pt</strong>}
      >
        <div aria-label={`Puntenbereik van ${scenario.worst} tot ${scenario.best}`} style={{ position: "relative", height: 48, marginBottom: 14 }}>
          <div style={{ position: "absolute", top: 23, insetInline: 0, height: 1, background: "var(--border-strong)" }} />
          <div style={{ position: "absolute", top: 8, left: `${(scenario.worst / maximum) * 100}%`, width: `${width}%`, height: 32, borderRadius: 9, border: "1px solid rgba(249,115,22,.4)", background: "var(--primary-soft)" }} />
          <div style={{ position: "absolute", top: 4, left: `${(scenario.realistic / maximum) * 100}%`, width: 4, height: 40, borderRadius: 4, background: "var(--primary)" }} />
        </div>
        <div className="metric-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          {[["Slechtste", scenario.worst], ["Realistisch", scenario.realistic], ["Beste", scenario.best]].map(([label, value]) => (
            <div key={label} className="glass-card" style={{ padding: 14 }}>
              <span className="metric-label">{label}</span>
              <strong className="metric-value" style={{ fontSize: "1.35rem" }}>{value} pt</strong>
            </div>
          ))}
        </div>
      </GraphCard>
    );
  }

  if (graphKey === "set_winloss") {
    if (!data.setWinLoss.length) return <EmptyGraphCard title="W/L per set" description="Winst en verlies per setnummer." />;
    return (
      <GraphCard title="W/L per set" description="Winst/verlies-verdeling en winstpercentage per setnummer.">
        <ChartFrame label="Combinatiediagram met setwinst en setverlies">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data.setWinLoss}>
              <CartesianGrid stroke={gridStroke} />
              <XAxis dataKey="set" tick={axisTick} />
              <YAxis yAxisId="count" allowDecimals={false} tick={axisTick} />
              <YAxis yAxisId="rate" orientation="right" domain={[0, 100]} tick={axisTick} unit="%" />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend />
              <Bar yAxisId="count" dataKey="wins" name="Gewonnen" stackId="sets" fill="#22c55e" />
              <Bar yAxisId="count" dataKey="losses" name="Verloren" stackId="sets" fill="#ef4444" radius={[4, 4, 0, 0]} />
              <Line yAxisId="rate" dataKey="winRate" name="Winst %" stroke="#f59e0b" strokeWidth={2} />
            </ComposedChart>
          </ResponsiveContainer>
        </ChartFrame>
      </GraphCard>
    );
  }

  if (graphKey === "close_blowout") {
    const value = data.closeBlowout;
    if (!value.total) return <EmptyGraphCard title="Close & Blowout sets" description="Close sets verschillen maximaal 3 punten; blowouts minimaal 8." />;
    const close = value.closeWins + value.closeLosses;
    const blocks = [
      ["Close sets", close, `${value.closeWins}W · ${value.closeLosses}V`],
      ["Dominante winsten", value.blowoutWins, "≥ 8 punten voor"],
      ["Zware nederlagen", value.blowoutLosses, "≥ 8 punten achter"],
    ] as const;
    return (
      <GraphCard title="Close & Blowout sets" description="Hoeveel van alle sets zijn close (≤3 punten) of een blowout (≥8 punten)?">
        <div className="metric-grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" }}>
          {blocks.map(([label, count, detail]) => (
            <div key={label} className="glass-card" style={{ padding: 14 }}>
              <span className="metric-label">{label}</span>
              <strong className="metric-value">{Math.round((count / value.total) * 100)}%</strong>
              <span className="muted">{count} sets · {detail}</span>
            </div>
          ))}
        </div>
      </GraphCard>
    );
  }

  if (graphKey === "set_diff") {
    if (!data.setDifference.length) return <EmptyGraphCard title="Setverschil en Moving Average" description="Puntverschil per set." />;
    return (
      <GraphCard title="Setverschil en Moving Average" description="Puntverschil per set met voortschrijdend gemiddelde over vier sets.">
        <ChartFrame label="Lijndiagram met puntverschil per set" minWidth={Math.max(560, data.setDifference.length * 38)} height={310}>
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data.setDifference} margin={{ bottom: 24 }}>
              <CartesianGrid stroke={gridStroke} />
              <XAxis dataKey="label" tick={axisTick} angle={-45} textAnchor="end" height={52} interval={0} />
              <YAxis tick={axisTick} />
              <ReferenceLine y={0} stroke="#94a3b8" />
              <Tooltip contentStyle={tooltipStyle} />
              <Line dataKey="difference" name="Verschil" stroke="#38bdf8" strokeWidth={2} dot={{ r: 3 }} />
              <Line dataKey="average" name="Gemiddelde" stroke="#f97316" strokeWidth={2.5} connectNulls={false} />
            </ComposedChart>
          </ResponsiveContainer>
        </ChartFrame>
      </GraphCard>
    );
  }

  if (graphKey === "avg_opponent_pos") {
    if (data.averageOpponentPosition.every((row) => row.average === 0)) return <EmptyGraphCard title="Gemiddelde positie tegenstanders" description="Al gespeeld tegenover nog te spelen." />;
    return (
      <GraphCard title="Gemiddelde positie tegenstanders" description="Gemiddelde huidige poulepositie: al gespeeld tegenover nog te spelen.">
        <ChartFrame label="Staafdiagram met gemiddelde tegenstanderpositie">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.averageOpponentPosition}>
              <CartesianGrid stroke={gridStroke} vertical={false} />
              <XAxis dataKey="name" tick={axisTick} />
              <YAxis allowDecimals={false} tick={axisTick} />
              <Tooltip contentStyle={tooltipStyle} />
              <Bar dataKey="average" name="Gem. positie" radius={[5, 5, 0, 0]}>
                {data.averageOpponentPosition.map((row) => <Cell key={row.name} fill={row.fill} />)}
                <LabelList dataKey="average" position="center" fill="#fff" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      </GraphCard>
    );
  }

  if (graphKey === "avg_points_set") {
    if (!data.pointsPerSet.length) return <EmptyGraphCard title="Gemiddelde punten per set (PV/PT)" description="Punten voor en tegen per setnummer." />;
    return (
      <GraphCard title="Gemiddelde punten per set (PV/PT)" description="Gemiddelde punten voor en punten tegen per setnummer.">
        <ChartFrame label="Staafdiagram met gemiddelde punten voor en tegen">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.pointsPerSet}>
              <CartesianGrid stroke={gridStroke} vertical={false} />
              <XAxis dataKey="set" tick={axisTick} />
              <YAxis tick={axisTick} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend />
              <Bar dataKey="own" name="Gem. PV" fill="#38bdf8" radius={[4, 4, 0, 0]} />
              <Bar dataKey="opponent" name="Gem. PT" fill="#ef4444" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartFrame>
      </GraphCard>
    );
  }

  if (graphKey === "performance_index") {
    if (!data.performanceIndex.length) return <EmptyGraphCard title="Prestatie Index" description="Prestatie tegenover relatieve tegenstandersterkte." />;
    return (
      <GraphCard title="Prestatie Index" description="Prestatiescore tegenover de relatieve sterkte van de tegenstander.">
        <ChartFrame label="Spreidingsdiagram met prestatie-index" height={320}>
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ right: 22, bottom: 18 }}>
              <CartesianGrid stroke={gridStroke} />
              <XAxis type="number" dataKey="strength" name="Relatieve sterkte" tick={axisTick} />
              <YAxis type="number" dataKey="performance" name="Prestatie" tick={axisTick} />
              <ZAxis range={[80, 80]} />
              <ReferenceLine x={0} stroke="#94a3b8" />
              <ReferenceLine y={0} stroke="#94a3b8" />
              <Tooltip contentStyle={tooltipStyle} cursor={{ strokeDasharray: "3 3" }} />
              <Scatter data={data.performanceIndex} name="Wedstrijden" fill="#38bdf8" />
            </ScatterChart>
          </ResponsiveContainer>
        </ChartFrame>
      </GraphCard>
    );
  }

  return null;
}
