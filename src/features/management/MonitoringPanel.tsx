import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ChevronDown, ChevronUp, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { MetricCard } from "@/components/MetricCard";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { PageState } from "@/components/ui/PageState";
import { managementKeys, useMonitoringData } from "@/features/management/managementQueries";
import { requireSupabase } from "@/lib/supabase";

interface MonitoringPanelProps {
  seasonId: string | null;
}

function timeAgo(value: string, now: number): string {
  const seconds = Math.max(0, Math.floor((now - Date.parse(value)) / 1_000));
  if (seconds < 60) return `${seconds} sec. geleden`;
  if (seconds < 3_600) return `${Math.floor(seconds / 60)} min. geleden`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3_600)} uur geleden`;
  return `${Math.floor(seconds / 86_400)} dagen geleden`;
}

export function MonitoringPanel({ seasonId }: MonitoringPanelProps) {
  const query = useMonitoringData();
  const queryClient = useQueryClient();
  const [expandedError, setExpandedError] = useState<string | null>(null);
  const syncAll = useMutation({
    mutationFn: async () => {
      if (!seasonId) throw new Error("Kies eerst een seizoen.");
      const { data, error } = await requireSupabase().functions.invoke("nevobo-sync", {
        body: { action: "sync-all", mode: "all", seasonId },
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error ?? "Synchroniseren mislukt.");
      if (typeof data?.matchCount === "number") return data.matchCount;
      if (typeof data?.matches === "number") return data.matches;
      if (Array.isArray(data?.matches)) return data.matches.length;
      return null;
    },
    onSuccess: async (count) => {
      toast.success(count === null ? "Alle gekoppelde teams zijn verwerkt." : `${count} wedstrijden verwerkt.`);
      await queryClient.invalidateQueries({ queryKey: managementKeys.monitoring });
    },
  });

  if (query.isLoading) return <PageState type="loading" />;
  if (query.isError || !query.data) return <PageState type="error" />;

  const { runs, errors, teams } = query.data;
  const now = query.dataUpdatedAt;
  const errors24Hours = errors.filter((error) => now - Date.parse(error.created_at) < 24 * 60 * 60 * 1_000);
  const successfulRuns = runs.filter((run) => run.status === "success").length;
  const teamNames = new Map(teams.map((team) => [team.id, team.name]));

  return (
    <div className="section-stack">
      <div className="metric-grid">
        <MetricCard label="Fouten 24 uur" value={errors24Hours.length} />
        <MetricCard label="Fouten 7 dagen" value={errors.length} />
        <MetricCard label="Geslaagde syncs" value={successfulRuns} />
        <MetricCard label="Laatste sync" value={runs[0] ? timeAgo(runs[0].started_at, now) : "–"} />
      </div>

      <Card>
        <CardHeader description="Synchroniseer alle teams die voor dit seizoen een geldige koppeling en automatische synchronisatie hebben.">
          Synchronisatie
        </CardHeader>
        <div className="filter-row">
          <Button variant="secondary" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw size={17} aria-hidden="true" /> Vernieuwen</Button>
          <Button disabled={!seasonId || syncAll.isPending} onClick={() => syncAll.mutate()}><RefreshCw size={17} aria-hidden="true" /> {syncAll.isPending ? "Bezig…" : "Alles synchroniseren"}</Button>
        </div>
        {runs.length === 0 ? <PageState type="empty">Er zijn nog geen synchronisaties geregistreerd.</PageState> : (
          <div className="table-shell">
            <table className="table">
              <thead><tr><th>Gestart</th><th>Team</th><th>Modus</th><th>Status</th><th>Wedstrijden</th><th>Melding</th></tr></thead>
              <tbody>{runs.map((run) => (
                <tr key={run.id}>
                  <td>{new Date(run.started_at).toLocaleString("nl-NL")}</td>
                  <td>{run.team_id ? teamNames.get(run.team_id) ?? run.team_id.slice(0, 8) : "Alle teams"}</td>
                  <td>{run.mode}</td>
                  <td><Badge tone={run.status === "success" ? "active" : run.status === "failed" ? "archived" : run.status === "running" ? "planning" : "default"}>{run.status}</Badge></td>
                  <td className="table-number">{run.match_count}</td>
                  <td>{run.message ?? "–"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader description="De vijftig meest recente fouten uit de afgelopen zeven dagen.">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><AlertTriangle size={18} aria-hidden="true" /> Fouten</span>
        </CardHeader>
        {errors.length === 0 ? <PageState type="empty">Geen fouten in de afgelopen zeven dagen.</PageState> : (
          <div className="grid" style={{ gap: 8 }}>
            {errors.map((error) => {
              const expanded = expandedError === error.id;
              return (
                <article key={error.id} style={{ padding: 12, border: "1px solid var(--border)", borderRadius: 10, background: "rgba(23, 32, 51, 0.46)" }}>
                  <button
                    type="button"
                    aria-expanded={expanded}
                    onClick={() => setExpandedError(expanded ? null : error.id)}
                    style={{ display: "flex", width: "100%", minHeight: 44, alignItems: "center", justifyContent: "space-between", gap: 12, padding: 0, border: 0, background: "transparent", textAlign: "left", cursor: "pointer" }}
                  >
                    <span style={{ minWidth: 0 }}>
                      <strong>{error.message}</strong><br />
                      <span className="muted">{error.source} · {error.team_id ? teamNames.get(error.team_id) ?? error.team_id.slice(0, 8) : "algemeen"} · {timeAgo(error.created_at, now)}</span>
                    </span>
                    {expanded ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
                  </button>
                  {expanded ? (
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--border)" }}>
                      {error.route ? <p className="muted" style={{ margin: "0 0 8px" }}>Route: {error.route}</p> : null}
                      {error.stack ? <pre style={{ maxHeight: 240, margin: 0, overflow: "auto", whiteSpace: "pre-wrap", color: "var(--muted)", fontSize: "0.76rem" }}>{error.stack}</pre> : <p className="muted" style={{ margin: 0 }}>Geen stacktrace opgeslagen.</p>}
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
