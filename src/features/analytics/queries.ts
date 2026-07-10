import { useQuery } from "@tanstack/react-query";
import type { GraphVisibilityRow } from "@/features/analytics/types";
import { isSupabaseConfigured, requireSupabase } from "@/lib/supabase";

export function useGraphVisibility(teamId: string) {
  return useQuery({
    queryKey: ["analytics", "graph-visibility", teamId],
    enabled: isSupabaseConfigured && Boolean(teamId),
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("team_graph_visibility")
        .select("graph_key,graph_label,placement,sort_order")
        .eq("team_id", teamId)
        .order("sort_order");
      if (error) throw error;
      return (data ?? []) as GraphVisibilityRow[];
    },
  });
}
