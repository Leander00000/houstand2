import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { Card, CardHeader } from "@/components/ui/Card";
import type { PlayerSeasonMetrics } from "@/features/team-insights/playerMetrics";
import type { Match } from "@/domain/models";

interface PlayerInsightsChartsProps {
  metrics: PlayerSeasonMetrics[];
  attendanceMatches: Array<{ match: Match; present: number; eligible: number }>;
}

export function PlayerInsightsCharts({ metrics, attendanceMatches }: PlayerInsightsChartsProps) {
  const attendance = [...metrics]
    .sort((a, b) => b.attendancePercentage - a.attendancePercentage)
    .map((row) => ({ name: row.membership.players?.first_name ?? "–", value: row.attendancePercentage }));
  const totalSets = [...metrics]
    .sort((a, b) => b.setsPlayed - a.setsPlayed)
    .map((row) => ({ name: row.membership.players?.first_name ?? "–", value: row.setsPlayed }));
  const averageSets = [...metrics]
    .filter((row) => row.matchesPlayed > 0)
    .sort((a, b) => b.averageSets - a.averageSets)
    .map((row) => ({ name: row.membership.players?.first_name ?? "–", value: row.averageSets }));
  const perMatch = attendanceMatches.map((row, index) => ({ name: `#${index + 1}`, value: row.present }));

  return (
    <div className="player-chart-grid">
      <Card><CardHeader description="Alleen geschikte, gespeelde en voor statistiek geselecteerde wedstrijden.">% aanwezig per speler</CardHeader>
        <ResponsiveContainer width="100%" height={270}><BarChart data={attendance} margin={{ top: 20, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.12)" /><XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 10 }} /><YAxis domain={[0, 100]} tick={{ fill: "#94a3b8", fontSize: 10 }} /><Bar dataKey="value" fill="#f97316" radius={[4, 4, 0, 0]}><LabelList dataKey="value" position="top" fill="#cbd5e1" fontSize={10} formatter={(value: unknown) => `${value}%`} /></Bar></BarChart></ResponsiveContainer>
      </Card>
      <Card><CardHeader>Aanwezigen per wedstrijd</CardHeader>
        <ResponsiveContainer width="100%" height={270}><LineChart data={perMatch} margin={{ top: 20, right: 12, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.12)" /><XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 10 }} /><YAxis allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 10 }} /><Line type="monotone" dataKey="value" stroke="#f97316" strokeWidth={2} dot={{ fill: "#f97316", r: 3 }}><LabelList dataKey="value" position="top" fill="#cbd5e1" fontSize={10} /></Line></LineChart></ResponsiveContainer>
      </Card>
      <Card><CardHeader>Totaal sets per speler</CardHeader>
        <ResponsiveContainer width="100%" height={270}><BarChart data={totalSets} margin={{ top: 20, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.12)" /><XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 10 }} /><YAxis allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 10 }} /><Bar dataKey="value" fill="#f97316" radius={[4, 4, 0, 0]}><LabelList dataKey="value" position="top" fill="#cbd5e1" fontSize={10} /></Bar></BarChart></ResponsiveContainer>
      </Card>
      <Card><CardHeader>Gemiddelde sets per inzet</CardHeader>
        <ResponsiveContainer width="100%" height={270}><BarChart data={averageSets} margin={{ top: 20, right: 8, left: -18, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,.12)" /><XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 10 }} /><YAxis tick={{ fill: "#94a3b8", fontSize: 10 }} /><Bar dataKey="value" fill="#f97316" radius={[4, 4, 0, 0]}><LabelList dataKey="value" position="top" fill="#cbd5e1" fontSize={10} /></Bar></BarChart></ResponsiveContainer>
      </Card>
    </div>
  );
}
