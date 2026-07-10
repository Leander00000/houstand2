import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { Match, MatchPresence, Player, PlayerMembership, Season, Team } from "@/domain/models";
import { isSupabaseConfigured, requireSupabase } from "@/lib/supabase";

export const queryKeys = {
  seasons: ["seasons"] as const,
  teams: (seasonId: string | null) => ["teams", seasonId ?? "pending"] as const,
  team: (teamId: string, seasonId: string | null) => ["team", teamId, seasonId ?? "pending"] as const,
  matches: (seasonId: string | null) => ["matches", "season", seasonId ?? "pending"] as const,
  competitionMatches: (seasonId: string | null, competitionId: string | null) =>
    ["matches", "competition", seasonId ?? "pending", competitionId ?? "pending"] as const,
  opponentHistory: (teamName: string, opponent: string, currentSeasonId: string | null) =>
    ["matches", "opponent-history", teamName, opponent, currentSeasonId ?? "pending"] as const,
  teamMatches: (teamId: string, seasonId: string | null) => ["matches", "team", teamId, seasonId ?? "pending"] as const,
  memberships: (teamId: string | null, seasonId: string | null) => ["memberships", teamId ?? "all", seasonId ?? "pending"] as const,
  presence: (teamId: string, seasonId: string | null) => ["presence", teamId, seasonId ?? "pending"] as const,
  lineups: (teamId: string, seasonId: string | null) => ["lineups", teamId, seasonId ?? "pending"] as const,
};

interface PresenceSubscription {
  channel: RealtimeChannel;
  client: SupabaseClient;
  consumers: number;
}

const presenceSubscriptions = new Map<string, PresenceSubscription>();

function subscribeToPresence(teamId: string, seasonId: string, onChange: () => void): () => void {
  const key = `${teamId}:${seasonId}`;
  let subscription = presenceSubscriptions.get(key);

  if (subscription) {
    subscription.consumers += 1;
  } else {
    const client = requireSupabase();
    const channel = client
      .channel(`presence:${key}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "match_presence", filter: `team_id=eq.${teamId}` },
        onChange,
      )
      .subscribe();
    subscription = { channel, client, consumers: 1 };
    presenceSubscriptions.set(key, subscription);
  }

  return () => {
    const current = presenceSubscriptions.get(key);
    if (!current || current !== subscription) return;
    current.consumers -= 1;
    if (current.consumers > 0) return;
    presenceSubscriptions.delete(key);
    void current.client.removeChannel(current.channel);
  };
}

export function useSeasons() {
  return useQuery({
    queryKey: queryKeys.seasons,
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("seasons")
        .select("id,name,status,start_date,end_date,archived_at")
        .order("start_date", { ascending: false, nullsFirst: false });
      if (error) throw error;
      return (data ?? []) as unknown as Season[];
    },
  });
}

export function useTeams(seasonId: string | null) {
  return useQuery({
    queryKey: queryKeys.teams(seasonId),
    enabled: isSupabaseConfigured && Boolean(seasonId),
    queryFn: async () => {
      if (!seasonId) return [];
      const query = requireSupabase()
        .from("teams")
        .select("id,name,team_season_settings!inner(id,team_id,season_id,competition_id,nevobo_team_name,set_count,min_female,playing_system,has_libero,sync_enabled,competitions(id,season_id,name,source_url,set_count))")
        .eq("team_season_settings.season_id", seasonId)
        .order("name");

      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as Team[];
    },
  });
}

export function useTeam(teamId: string, seasonId: string | null) {
  return useQuery({
    queryKey: queryKeys.team(teamId, seasonId),
    enabled: isSupabaseConfigured && Boolean(teamId && seasonId),
    queryFn: async () => {
      if (!seasonId) return null;
      const query = requireSupabase()
        .from("teams")
        .select("id,name,team_season_settings!inner(id,team_id,season_id,competition_id,nevobo_team_name,set_count,min_female,playing_system,has_libero,sync_enabled,competitions(id,season_id,name,source_url,set_count))")
        .eq("id", teamId)
        .eq("team_season_settings.season_id", seasonId);

      const { data, error } = await query.single();
      if (error) throw error;
      return data as unknown as Team;
    },
  });
}

export function useMatches(seasonId: string | null) {
  return useQuery({
    queryKey: queryKeys.matches(seasonId),
    enabled: isSupabaseConfigured && Boolean(seasonId),
    queryFn: async () => {
      if (!seasonId) return [];
      const pageSize = 1_000;
      const matches: Match[] = [];
      for (let offset = 0; ; offset += pageSize) {
        let query = requireSupabase()
          .from("matches")
          .select("id,season_id,competition_id,nevobo_match_id,match_date,match_time,location,home_team,away_team,home_score,away_score,match_sets(id,match_id,set_number,home_points,away_points),match_teams(id,match_id,team_id,side,included_in_stats,teams(id,name))")
          .order("match_date")
          .order("match_time")
          .order("id")
          .range(offset, offset + pageSize - 1);

        query = query.eq("season_id", seasonId);
        const { data, error } = await query;
        if (error) throw error;
        const page = (data ?? []) as unknown as Match[];
        matches.push(...page);
        if (page.length < pageSize) return matches;
      }
    },
  });
}

export function useCompetitionMatches(seasonId: string | null, competitionId: string | null) {
  return useQuery({
    queryKey: queryKeys.competitionMatches(seasonId, competitionId),
    enabled: isSupabaseConfigured && Boolean(seasonId && competitionId),
    queryFn: async () => {
      if (!seasonId || !competitionId) return [];
      const pageSize = 1_000;
      const matches: Match[] = [];
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await requireSupabase()
          .from("matches")
          .select("id,season_id,competition_id,nevobo_match_id,match_date,match_time,location,home_team,away_team,home_score,away_score,match_sets(id,match_id,set_number,home_points,away_points),match_teams(id,match_id,team_id,side,included_in_stats,teams(id,name))")
          .eq("season_id", seasonId)
          .eq("competition_id", competitionId)
          .order("match_date")
          .order("match_time")
          .order("id")
          .range(offset, offset + pageSize - 1);
        if (error) throw error;
        const page = (data ?? []) as unknown as Match[];
        matches.push(...page);
        if (page.length < pageSize) return matches;
      }
    },
  });
}

interface OpponentHistoryOptions {
  teamName: string;
  opponent: string;
  currentSeasonId: string | null;
  enabled: boolean;
}

export type OpponentHistoryMatch = Pick<
  Match,
  "id" | "season_id" | "match_date" | "home_team" | "away_team" | "home_score" | "away_score"
>;

/** Explicitly opts into a cross-season query, narrowed to one direct opponent. */
export function useOpponentHistoryMatches({ teamName, opponent, currentSeasonId, enabled }: OpponentHistoryOptions) {
  return useQuery({
    queryKey: queryKeys.opponentHistory(teamName, opponent, currentSeasonId),
    enabled: isSupabaseConfigured && enabled && Boolean(teamName && opponent && currentSeasonId),
    queryFn: async () => {
      if (!teamName || !opponent || !currentSeasonId) return [];
      const pageSize = 1_000;
      const matches: OpponentHistoryMatch[] = [];
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await requireSupabase()
          .from("matches")
          .select("id,season_id,match_date,home_team,away_team,home_score,away_score")
          .neq("season_id", currentSeasonId)
          .in("home_team", [teamName, opponent])
          .in("away_team", [teamName, opponent])
          .order("match_date", { ascending: false })
          .order("match_time", { ascending: false })
          .order("id", { ascending: false })
          .range(offset, offset + pageSize - 1);
        if (error) throw error;
        const page = (data ?? []) as OpponentHistoryMatch[];
        matches.push(...page.filter((match) =>
          (match.home_team === teamName && match.away_team === opponent)
          || (match.home_team === opponent && match.away_team === teamName)));
        if (page.length < pageSize) return matches;
      }
    },
  });
}

export function useTeamMatches(teamId: string, seasonId: string | null) {
  return useQuery({
    queryKey: queryKeys.teamMatches(teamId, seasonId),
    enabled: isSupabaseConfigured && Boolean(teamId && seasonId),
    queryFn: async () => {
      if (!seasonId) return [];
      const pageSize = 1_000;
      const matches: Match[] = [];
      for (let offset = 0; ; offset += pageSize) {
        let query = requireSupabase()
          .from("matches")
          .select("id,season_id,competition_id,nevobo_match_id,match_date,match_time,location,home_team,away_team,home_score,away_score,match_sets(id,match_id,set_number,home_points,away_points),match_teams!inner(id,match_id,team_id,side,included_in_stats,teams(id,name))")
          .eq("match_teams.team_id", teamId)
          .order("match_date")
          .order("match_time")
          .order("id")
          .range(offset, offset + pageSize - 1);

        query = query.eq("season_id", seasonId);
        const { data, error } = await query;
        if (error) throw error;
        const page = (data ?? []) as unknown as Match[];
        matches.push(...page);
        if (page.length < pageSize) return matches;
      }
    },
  });
}

export function useMemberships(teamId: string | null, seasonId: string | null) {
  return useQuery({
    queryKey: queryKeys.memberships(teamId, seasonId),
    enabled: isSupabaseConfigured && Boolean(seasonId),
    queryFn: async () => {
      if (!seasonId) return [];
      let query = requireSupabase()
        .from("player_season_memberships")
        .select("id,player_id,team_id,season_id,shirt_number,status,joined_on,left_on,players(id,first_name,last_name,gender,player_roles(id,player_id,role,priority)),teams(id,name)")
        .order("shirt_number");

      if (teamId) query = query.eq("team_id", teamId);
      query = query.eq("season_id", seasonId);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as PlayerMembership[];
    },
  });
}

export function usePlayers() {
  return useQuery({
    queryKey: ["players"],
    enabled: isSupabaseConfigured,
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("players")
        .select("id,first_name,last_name,gender,player_roles(id,player_id,role,priority),player_season_memberships(id,player_id,team_id,season_id,shirt_number,status,joined_on,left_on,teams(id,name))")
        .order("first_name");
      if (error) throw error;
      return (data ?? []) as unknown as Player[];
    },
  });
}

export function usePresence(teamId: string, seasonId: string | null) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.presence(teamId, seasonId),
    enabled: isSupabaseConfigured && Boolean(teamId && seasonId),
    queryFn: async () => {
      if (!seasonId) return [];
      const presenceQuery = requireSupabase()
        .from("match_presence")
        .select("id,match_id,team_id,player_id,status,matches!inner(season_id)")
        .eq("team_id", teamId)
        .eq("matches.season_id", seasonId);
      const { data, error } = await presenceQuery;
      if (error) throw error;
      return (data ?? []) as unknown as MatchPresence[];
    },
  });

  useEffect(() => {
    if (!isSupabaseConfigured || !teamId || !seasonId) return;
    return subscribeToPresence(teamId, seasonId, () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.presence(teamId, seasonId), exact: true });
    });
  }, [queryClient, seasonId, teamId]);

  return query;
}

export interface LineupRow {
  id: string;
  match_id: string;
  team_id: string;
  set_number: number;
  position_index: number;
  player_id: string;
  role: string;
}

export function useLineups(teamId: string, seasonId: string | null) {
  return useQuery({
    queryKey: queryKeys.lineups(teamId, seasonId),
    enabled: isSupabaseConfigured && Boolean(teamId && seasonId),
    queryFn: async () => {
      if (!seasonId) return [];
      const query = requireSupabase()
        .from("match_lineups")
        .select("id,match_id,team_id,set_number,position_index,player_id,role,matches!inner(season_id)")
        .eq("team_id", teamId)
        .eq("matches.season_id", seasonId);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as LineupRow[];
    },
  });
}
