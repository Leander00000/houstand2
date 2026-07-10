import type { Match, MatchPresence, PlayerMembership } from "@/domain/models";
import type { LineupRow } from "@/data/queries";
import { hasRecordedResult, isIncludedForTeam } from "@/features/team-insights/matchMetrics";
import { isMembershipEligible } from "@/features/team-insights/readiness";

export interface PlayerRoleUsage {
  role: string;
  count: number;
  percentage: number;
}

export interface PlayerRecentMatch {
  matchId: string;
  matchDate: string;
  presence: string;
  played: boolean;
}

export interface PlayerSeasonMetrics {
  membership: PlayerMembership;
  eligibleMatches: number;
  presentMatches: number;
  respondedMatches: number;
  attendancePercentage: number;
  setsPlayed: number;
  matchesPlayed: number;
  averageSets: number;
  roleUsage: PlayerRoleUsage[];
  recent: PlayerRecentMatch[];
}

export function buildPlayerSeasonMetrics(
  membership: PlayerMembership,
  matches: Match[],
  presence: MatchPresence[],
  lineups: LineupRow[],
): PlayerSeasonMetrics {
  const eligibleMatches = matches
    .filter((match) => isIncludedForTeam(match, membership.team_id))
    .filter(hasRecordedResult)
    .filter((match) => isMembershipEligible(membership, match.match_date))
    .sort((a, b) => a.match_date.localeCompare(b.match_date));
  const eligibleIds = new Set(eligibleMatches.map((match) => match.id));
  const presenceByMatch = new Map(
    presence
      .filter((row) => row.player_id === membership.player_id && eligibleIds.has(row.match_id))
      .map((row) => [row.match_id, row.status]),
  );
  const playerLineups = lineups.filter(
    (row) => row.player_id === membership.player_id && eligibleIds.has(row.match_id),
  );
  const setKeys = new Set(playerLineups.map((row) => `${row.match_id}:${row.set_number}`));
  const playedMatchIds = new Set(playerLineups.map((row) => row.match_id));
  const roleCounts = new Map<string, number>();
  for (const row of playerLineups) roleCounts.set(row.role, (roleCounts.get(row.role) ?? 0) + 1);
  const presentMatches = eligibleMatches.filter((match) => presenceByMatch.get(match.id) === "present").length;
  const respondedMatches = eligibleMatches.filter((match) => {
    const status = presenceByMatch.get(match.id);
    return Boolean(status && status !== "unknown");
  }).length;
  const setsPlayed = setKeys.size;

  return {
    membership,
    eligibleMatches: eligibleMatches.length,
    presentMatches,
    respondedMatches,
    attendancePercentage: eligibleMatches.length ? Math.round((presentMatches / eligibleMatches.length) * 100) : 0,
    setsPlayed,
    matchesPlayed: playedMatchIds.size,
    averageSets: playedMatchIds.size ? Math.round((setsPlayed / playedMatchIds.size) * 10) / 10 : 0,
    roleUsage: [...roleCounts.entries()]
      .map(([role, count]) => ({ role, count, percentage: setsPlayed ? Math.round((count / setsPlayed) * 100) : 0 }))
      .sort((a, b) => b.count - a.count || a.role.localeCompare(b.role)),
    recent: eligibleMatches.slice(-5).map((match) => ({
      matchId: match.id,
      matchDate: match.match_date,
      presence: presenceByMatch.get(match.id) ?? "unknown",
      played: playedMatchIds.has(match.id),
    })),
  };
}

export function buildTeamPlayerMetrics(
  memberships: PlayerMembership[],
  matches: Match[],
  presence: MatchPresence[],
  lineups: LineupRow[],
): PlayerSeasonMetrics[] {
  return memberships.map((membership) => buildPlayerSeasonMetrics(membership, matches, presence, lineups));
}

export function attendanceByMatch(
  memberships: PlayerMembership[],
  matches: Match[],
  presence: MatchPresence[],
  teamId: string,
): Array<{ match: Match; present: number; eligible: number }> {
  const statusByKey = new Map(presence.map((row) => [`${row.match_id}:${row.player_id}`, row.status]));
  return matches
    .filter((match) => isIncludedForTeam(match, teamId) && hasRecordedResult(match))
    .sort((a, b) => a.match_date.localeCompare(b.match_date))
    .map((match) => {
      const eligibleMemberships = memberships.filter((membership) => isMembershipEligible(membership, match.match_date));
      return {
        match,
        eligible: eligibleMemberships.length,
        present: eligibleMemberships.filter(
          (membership) => statusByKey.get(`${match.id}:${membership.player_id}`) === "present",
        ).length,
      };
    });
}
