import { useQuery } from "@tanstack/react-query";
import type { Competition, Player, Season, Team, TeamSeasonSettings } from "@/domain/models";
import { isSupabaseConfigured, requireSupabase } from "@/lib/supabase";
import type { ErrorLogRow, GraphSetting, ManagedMembership, ManagedTeam, SyncRun } from "@/features/management/managementTypes";

export const managementKeys = {
  memberships: (teamId: string, seasonId: string | null) => ["management", "memberships", teamId, seasonId] as const,
  historicalPlayers: (teamId: string, seasonId: string | null) => ["management", "historical-players", teamId, seasonId] as const,
  settings: (teamId: string, seasonId: string | null) => ["management", "settings", teamId, seasonId] as const,
  graphs: (teamId: string) => ["management", "graphs", teamId] as const,
  adminTeams: (seasonId: string | null) => ["management", "admin-teams", seasonId] as const,
  competitions: (seasonId: string | null) => ["management", "competitions", seasonId] as const,
  monitoring: ["management", "monitoring"] as const,
};

export function useManagedMemberships(teamId: string, seasonId: string | null) {
  return useQuery({
    queryKey: managementKeys.memberships(teamId, seasonId),
    enabled: isSupabaseConfigured && Boolean(teamId && seasonId),
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("player_season_memberships")
        .select("id,player_id,team_id,season_id,shirt_number,status,joined_on,left_on,players(id,first_name,last_name,gender,player_roles(id,player_id,role,priority))")
        .eq("team_id", teamId)
        .eq("season_id", seasonId!)
        .order("shirt_number");
      if (error) throw error;
      return (data ?? []) as unknown as ManagedMembership[];
    },
  });
}

export function useHistoricalTeamPlayers(teamId: string, seasonId: string | null) {
  return useQuery({
    queryKey: managementKeys.historicalPlayers(teamId, seasonId),
    enabled: isSupabaseConfigured && Boolean(teamId && seasonId),
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("players")
        .select("id,first_name,last_name,gender,player_roles(id,player_id,role,priority),player_season_memberships!inner(id,player_id,team_id,season_id,shirt_number,status,joined_on,left_on)")
        .eq("player_season_memberships.team_id", teamId)
        .order("first_name");
      if (error) throw error;
      return (data ?? []) as unknown as Player[];
    },
  });
}

export function useTeamManagementData(teamId: string, seasonId: string | null) {
  return useQuery({
    queryKey: managementKeys.settings(teamId, seasonId),
    enabled: isSupabaseConfigured && Boolean(teamId && seasonId),
    queryFn: async () => {
      const client = requireSupabase();
      const [teamResult, settingsResult, competitionsResult] = await Promise.all([
        client.from("teams").select("id,name").eq("id", teamId).single(),
        client
          .from("team_season_settings")
          .select("id,team_id,season_id,competition_id,nevobo_team_name,set_count,min_female,playing_system,has_libero,sync_enabled,competitions(id,season_id,name,source_url,set_count)")
          .eq("team_id", teamId)
          .eq("season_id", seasonId!)
          .maybeSingle(),
        client
          .from("competitions")
          .select("id,season_id,name,source_url,set_count")
          .eq("season_id", seasonId!)
          .order("name"),
      ]);
      if (teamResult.error) throw teamResult.error;
      if (settingsResult.error) throw settingsResult.error;
      if (competitionsResult.error) throw competitionsResult.error;
      return {
        team: teamResult.data as Team,
        settings: settingsResult.data as unknown as TeamSeasonSettings | null,
        competitions: (competitionsResult.data ?? []) as unknown as Competition[],
      };
    },
  });
}

export function useGraphSettings(teamId: string) {
  return useQuery({
    queryKey: managementKeys.graphs(teamId),
    enabled: isSupabaseConfigured && Boolean(teamId),
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("team_graph_visibility")
        .select("id,team_id,graph_key,graph_label,placement,sort_order")
        .eq("team_id", teamId)
        .order("sort_order");
      if (error) throw error;
      return (data ?? []) as unknown as GraphSetting[];
    },
  });
}

export function useAdminTeams(seasonId: string | null) {
  return useQuery({
    queryKey: managementKeys.adminTeams(seasonId),
    enabled: isSupabaseConfigured && Boolean(seasonId),
    queryFn: async () => {
      if (!seasonId) return [];
      const query = requireSupabase()
        .from("teams")
        .select("id,name,team_season_settings!inner(id,team_id,season_id,competition_id,nevobo_team_name,set_count,min_female,playing_system,has_libero,sync_enabled,competitions(id,season_id,name,source_url,set_count)),player_season_memberships(id,season_id,status)")
        .eq("team_season_settings.season_id", seasonId)
        .eq("player_season_memberships.season_id", seasonId)
        .order("name");
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as ManagedTeam[];
    },
  });
}

export function useCompetitions(seasonId: string | null) {
  return useQuery({
    queryKey: managementKeys.competitions(seasonId),
    enabled: isSupabaseConfigured && Boolean(seasonId),
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("competitions")
        .select("id,season_id,name,source_url,set_count")
        .eq("season_id", seasonId!)
        .order("name");
      if (error) throw error;
      return (data ?? []) as unknown as Competition[];
    },
  });
}

export function useMonitoringData() {
  return useQuery({
    queryKey: managementKeys.monitoring,
    enabled: isSupabaseConfigured,
    refetchInterval: 60_000,
    queryFn: async () => {
      const client = requireSupabase();
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1_000).toISOString();
      const [runsResult, errorsResult, teamsResult, seasonsResult] = await Promise.all([
        client
          .from("sync_runs")
          .select("id,season_id,team_id,competition_id,status,mode,match_count,message,details,started_at,finished_at")
          .order("started_at", { ascending: false })
          .limit(50),
        client
          .from("error_log")
          .select("id,created_at,team_id,route,source,level,message,stack,context")
          .gte("created_at", since)
          .order("created_at", { ascending: false })
          .limit(50),
        client.from("teams").select("id,name").order("name"),
        client.from("seasons").select("id,name,status,start_date,end_date,archived_at").order("start_date", { ascending: false }),
      ]);
      if (runsResult.error) throw runsResult.error;
      if (errorsResult.error) throw errorsResult.error;
      if (teamsResult.error) throw teamsResult.error;
      if (seasonsResult.error) throw seasonsResult.error;
      return {
        runs: (runsResult.data ?? []) as unknown as SyncRun[],
        errors: (errorsResult.data ?? []) as unknown as ErrorLogRow[],
        teams: (teamsResult.data ?? []) as Team[],
        seasons: (seasonsResult.data ?? []) as Season[],
      };
    },
  });
}
