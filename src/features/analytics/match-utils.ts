import type { Match, MatchSet } from "@/domain/models";

export interface TeamSet {
  number: number;
  own: number;
  opponent: number;
}

export function includedInStats(match: Match, teamId: string): boolean {
  const trackedTeam = match.match_teams?.find((row) => row.team_id === teamId);
  return trackedTeam?.included_in_stats !== false;
}

export function played(match: Match): boolean {
  return match.home_score > 0 || match.away_score > 0;
}

export function isHome(match: Match, teamName: string): boolean {
  return match.home_team === teamName;
}

export function opponentName(match: Match, teamName: string): string {
  return isHome(match, teamName) ? match.away_team : match.home_team;
}

export function ownMatchScore(match: Match, teamName: string): [number, number] {
  return isHome(match, teamName)
    ? [match.home_score, match.away_score]
    : [match.away_score, match.home_score];
}

export function teamSets(match: Match, teamName: string): TeamSet[] {
  const home = isHome(match, teamName);
  return [...(match.match_sets ?? [])]
    .sort((left, right) => left.set_number - right.set_number)
    .map((set: MatchSet) => ({
      number: set.set_number,
      own: home ? set.home_points : set.away_points,
      opponent: home ? set.away_points : set.home_points,
    }));
}

export function countedMatches(matches: Match[], teamId: string): Match[] {
  return matches.filter((match) => includedInStats(match, teamId));
}

export function round(value: number, decimals = 1): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function percent(wins: number, total: number): number {
  return total > 0 ? Math.round((wins / total) * 100) : 0;
}
