import { useQuery } from "@tanstack/react-query";
import type { Match, MatchPresence, PlayerMembership, Season, Team } from "@/domain/models";
import type {
  MatchDetailRecord,
  StoredLineupRow,
  StoredSetConfig,
  TeamMatchNote,
} from "@/features/match-detail/types";
import { isSupabaseConfigured, requireSupabase } from "@/lib/supabase";

export const matchDetailKeys = {
  match: (matchId: string, teamId: string) => ["match-detail", matchId, teamId] as const,
  team: (teamId: string, seasonId?: string) => ["match-detail", "team", teamId, seasonId ?? "pending"] as const,
  teamMatches: (teamId: string, seasonId?: string) => ["match-detail", "matches", teamId, seasonId ?? "pending"] as const,
  poolMatches: (seasonId?: string, competitionId?: string | null) =>
    ["match-detail", "pool", seasonId ?? "pending", competitionId ?? "unassigned"] as const,
  memberships: (teamId: string, seasonId?: string) => ["match-detail", "memberships", teamId, seasonId ?? "pending"] as const,
  presence: (matchId: string, teamId: string) => ["match-detail", "presence", matchId, teamId] as const,
  lineups: (matchId: string, teamId: string) => ["match-detail", "lineups", matchId, teamId] as const,
  configs: (matchId: string, teamId: string) => ["match-detail", "configs", matchId, teamId] as const,
  notes: (teamId: string, seasonId?: string) => ["match-detail", "notes", teamId, seasonId ?? "pending"] as const,
  season: (seasonId?: string) => ["match-detail", "season", seasonId ?? "pending"] as const,
};

export function useMatchDetailData(matchId: string, teamId: string) {
  const matchQuery = useQuery({
    queryKey: matchDetailKeys.match(matchId, teamId),
    enabled: isSupabaseConfigured && Boolean(matchId && teamId),
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("matches")
        .select("id,season_id,competition_id,nevobo_match_id,match_date,match_time,location,home_team,away_team,home_score,away_score,match_sets(id,match_id,set_number,home_points,away_points),match_teams!inner(id,match_id,team_id,side,included_in_stats,teams(id,name))")
        .eq("id", matchId)
        .eq("match_teams.team_id", teamId)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as MatchDetailRecord | null;
    },
  });

  const seasonId = matchQuery.data?.season_id;
  const competitionId = matchQuery.data?.competition_id;
  const childEnabled = isSupabaseConfigured && Boolean(seasonId && teamId);

  const seasonQuery = useQuery({
    queryKey: matchDetailKeys.season(seasonId),
    enabled: childEnabled,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("seasons")
        .select("id,name,status,start_date,end_date,archived_at")
        .eq("id", seasonId as string)
        .single();
      if (error) throw error;
      return data as unknown as Season;
    },
  });

  const teamQuery = useQuery({
    queryKey: matchDetailKeys.team(teamId, seasonId),
    enabled: childEnabled,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("teams")
        .select("id,name,team_season_settings!inner(id,team_id,season_id,competition_id,nevobo_team_name,set_count,min_female,playing_system,has_libero,sync_enabled,competitions(id,season_id,name,source_url,set_count))")
        .eq("id", teamId)
        .eq("team_season_settings.season_id", seasonId as string)
        .single();
      if (error) throw error;
      return data as unknown as Team;
    },
  });

  const teamMatchesQuery = useQuery({
    queryKey: matchDetailKeys.teamMatches(teamId, seasonId),
    enabled: childEnabled,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("matches")
        .select("id,season_id,competition_id,nevobo_match_id,match_date,match_time,location,home_team,away_team,home_score,away_score,match_sets(id,match_id,set_number,home_points,away_points),match_teams!inner(id,match_id,team_id,side,included_in_stats,teams(id,name))")
        .eq("season_id", seasonId as string)
        .eq("match_teams.team_id", teamId)
        .order("match_date")
        .order("match_time");
      if (error) throw error;
      return (data ?? []) as unknown as Match[];
    },
  });

  const poolMatchesQuery = useQuery({
    queryKey: matchDetailKeys.poolMatches(seasonId, competitionId),
    enabled: childEnabled,
    queryFn: async () => {
      const pageSize = 1_000;
      const matches: Match[] = [];
      for (let offset = 0; ; offset += pageSize) {
        let query = requireSupabase()
          .from("matches")
          .select("id,season_id,competition_id,nevobo_match_id,match_date,match_time,location,home_team,away_team,home_score,away_score,match_sets(id,match_id,set_number,home_points,away_points),match_teams(id,match_id,team_id,side,included_in_stats,teams(id,name))")
          .eq("season_id", seasonId as string)
          .order("match_date")
          .order("match_time")
          .order("id")
          .range(offset, offset + pageSize - 1);
        query = competitionId
          ? query.eq("competition_id", competitionId)
          : query.is("competition_id", null);
        const { data, error } = await query;
        if (error) throw error;
        const page = (data ?? []) as unknown as Match[];
        matches.push(...page);
        if (page.length < pageSize) return matches;
      }
    },
  });

  const membershipsQuery = useQuery({
    queryKey: matchDetailKeys.memberships(teamId, seasonId),
    enabled: childEnabled,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("player_season_memberships")
        .select("id,player_id,team_id,season_id,shirt_number,status,joined_on,left_on,players(id,first_name,last_name,gender,player_roles(id,player_id,role,priority)),teams(id,name)")
        .eq("team_id", teamId)
        .eq("season_id", seasonId as string)
        .order("shirt_number");
      if (error) throw error;
      return (data ?? []) as unknown as PlayerMembership[];
    },
  });

  const presenceQuery = useQuery({
    queryKey: matchDetailKeys.presence(matchId, teamId),
    enabled: childEnabled,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("match_presence")
        .select("id,match_id,team_id,player_id,status")
        .eq("match_id", matchId)
        .eq("team_id", teamId);
      if (error) throw error;
      return (data ?? []) as unknown as MatchPresence[];
    },
  });

  const lineupsQuery = useQuery({
    queryKey: matchDetailKeys.lineups(matchId, teamId),
    enabled: childEnabled,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("match_lineups")
        .select("id,match_id,team_id,set_number,position_index,player_id,role")
        .eq("match_id", matchId)
        .eq("team_id", teamId)
        .order("set_number")
        .order("position_index");
      if (error) throw error;
      return (data ?? []) as unknown as StoredLineupRow[];
    },
  });

  const configsQuery = useQuery({
    queryKey: matchDetailKeys.configs(matchId, teamId),
    enabled: childEnabled,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("match_set_config")
        .select("id,match_id,team_id,set_number,playing_system,has_libero")
        .eq("match_id", matchId)
        .eq("team_id", teamId)
        .order("set_number");
      if (error) throw error;
      return (data ?? []) as unknown as StoredSetConfig[];
    },
  });

  const notesQuery = useQuery({
    queryKey: matchDetailKeys.notes(teamId, seasonId),
    enabled: childEnabled,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("match_notes")
        .select("id,match_id,team_id,notes,matches!inner(season_id)")
        .eq("team_id", teamId)
        .eq("matches.season_id", seasonId as string);
      if (error) throw error;
      return (data ?? []) as unknown as TeamMatchNote[];
    },
  });

  const childQueries = [seasonQuery, teamQuery, teamMatchesQuery, poolMatchesQuery, membershipsQuery, presenceQuery, lineupsQuery, configsQuery, notesQuery];
  return {
    matchQuery,
    seasonQuery,
    teamQuery,
    teamMatchesQuery,
    poolMatchesQuery,
    membershipsQuery,
    presenceQuery,
    lineupsQuery,
    configsQuery,
    notesQuery,
    isLoading: matchQuery.isLoading || (Boolean(matchQuery.data) && childQueries.some((query) => query.isLoading)),
    isError: matchQuery.isError || childQueries.some((query) => query.isError),
  };
}
