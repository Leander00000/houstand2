import { useMutation, useQueryClient } from "@tanstack/react-query";
import { BarChart3, EyeOff, FlaskConical } from "lucide-react";
import { toast } from "sonner";
import { Card, CardHeader } from "@/components/ui/Card";
import { PageState } from "@/components/ui/PageState";
import type { Placement } from "@/domain/models";
import { GRAPH_REGISTRY, PLACEMENT_OPTIONS } from "@/features/management/managementConfig";
import { managementKeys, useGraphSettings } from "@/features/management/managementQueries";
import { requireSupabase } from "@/lib/supabase";

interface GraphPlacementManagerProps {
  teamId: string;
}

const placementIcon = {
  statistics: BarChart3,
  lab: FlaskConical,
  hidden: EyeOff,
} as const;

export function GraphPlacementManager({ teamId }: GraphPlacementManagerProps) {
  const query = useGraphSettings(teamId);
  const queryClient = useQueryClient();
  const updatePlacement = useMutation({
    mutationFn: async ({ graphKey, placement }: { graphKey: string; placement: Placement }) => {
      const definition = GRAPH_REGISTRY.find((graph) => graph.key === graphKey);
      if (!definition) throw new Error("Onbekende grafiek.");
      const { error } = await requireSupabase().from("team_graph_visibility").upsert(
        {
          team_id: teamId,
          graph_key: graphKey,
          graph_label: definition.label,
          placement,
          sort_order: definition.sortOrder,
        },
        { onConflict: "team_id,graph_key" },
      );
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Grafiekindeling opgeslagen.");
      await queryClient.invalidateQueries({ queryKey: managementKeys.graphs(teamId) });
    },
  });

  if (query.isLoading) return <PageState type="loading" />;
  if (query.isError) return <PageState type="error" />;

  const saved = new Map((query.data ?? []).map((setting) => [setting.graph_key, setting.placement]));

  return (
    <Card>
      <CardHeader description="Bepaal per onderdeel of het bij Statistieken, in het Lab of helemaal niet wordt getoond.">
        Grafieken beheren
      </CardHeader>
      <div className="grid" style={{ gap: 8 }}>
        {GRAPH_REGISTRY.map((graph) => {
          const placement = saved.get(graph.key) ?? graph.defaultPlacement;
          const Icon = placementIcon[placement];
          return (
            <div
              key={graph.key}
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                alignItems: "center",
                gap: 12,
                minHeight: 58,
                padding: "8px 10px",
                border: "1px solid var(--border)",
                borderRadius: 10,
                background: "rgba(23, 32, 51, 0.46)",
              }}
            >
              <span style={{ display: "flex", minWidth: 0, alignItems: "center", gap: 9 }}>
                <Icon size={17} aria-hidden="true" style={{ flex: "0 0 auto", color: "var(--primary)" }} />
                <strong style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{graph.label}</strong>
              </span>
              <label>
                <span className="sr-only">Plaatsing voor {graph.label}</span>
                <select
                  className="select"
                  value={placement}
                  disabled={updatePlacement.isPending}
                  onChange={(event) => updatePlacement.mutate({ graphKey: graph.key, placement: event.target.value as Placement })}
                >
                  {PLACEMENT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
