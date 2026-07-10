import { useQuery } from "@tanstack/react-query";
import { isSupabaseConfigured, requireSupabase } from "@/lib/supabase";

export function useAssociationLastSync(seasonId: string | null) {
  return useQuery({
    queryKey: ["association", "last-sync", seasonId ?? "pending"],
    enabled: isSupabaseConfigured && Boolean(seasonId),
    queryFn: async () => {
      if (!seasonId) return null;
      const client = requireSupabase();
      const { data: authData } = await client.auth.getSession();

      // Only admins can see association-wide sync runs. A team session is
      // intentionally scoped to its own runs and would produce a misleading
      // "last association sync" timestamp here.
      if (authData.session?.user.app_metadata?.houstand_role === "admin") {
        const { data: syncRun, error: syncError } = await client
          .from("sync_runs")
          .select("finished_at")
          .eq("season_id", seasonId)
          .eq("status", "success")
          .not("finished_at", "is", null)
          .order("finished_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (syncError) throw syncError;
        if (syncRun?.finished_at) return syncRun.finished_at;
      }

      // Public visitors cannot read sync_runs; match updates are the public fallback.
      const { data, error } = await client
        .from("matches")
        .select("updated_at")
        .eq("season_id", seasonId)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data?.updated_at ?? null;
    },
  });
}

export function relativeSyncTime(timestamp: string | null | undefined, now = Date.now()) {
  if (!timestamp) return null;
  const seconds = Math.max(0, Math.floor((now - Date.parse(timestamp)) / 1_000));
  if (seconds < 60) return "zojuist";
  if (seconds < 3_600) return `${Math.floor(seconds / 60)} min geleden`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3_600)} uur geleden`;
  const days = Math.floor(seconds / 86_400);
  return `${days} dag${days === 1 ? "" : "en"} geleden`;
}
