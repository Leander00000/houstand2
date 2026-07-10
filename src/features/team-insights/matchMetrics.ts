import type { Match } from "@/domain/models";

export type TeamResult = "win" | "draw" | "loss";
export type SetFlowResult = "W" | "G" | "V";

export interface MatchPointBalance {
  pointsFor: number;
  pointsAgainst: number;
  difference: number;
  hasPointData: boolean;
}

export interface MatchHighlight {
  match: Match;
  opponent: string;
  score: string;
  difference: number;
}

export interface TeamSeasonSummary {
  played: number;
  wins: number;
  draws: number;
  losses: number;
  setsFor: number;
  setsAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
  form: Array<"W" | "G" | "V">;
  streak: { result: "W" | "G" | "V"; length: number } | null;
  bestMatch: MatchHighlight | null;
  worstMatch: MatchHighlight | null;
}

export function teamSide(match: Match, teamName: string): "home" | "away" | null {
  if (match.home_team === teamName) return "home";
  if (match.away_team === teamName) return "away";
  return null;
}

export function opponentFor(match: Match, teamName: string): string | null {
  const side = teamSide(match, teamName);
  if (side === "home") return match.away_team;
  if (side === "away") return match.home_team;
  return null;
}

export function hasRecordedResult(match: Match): boolean {
  return match.home_score > 0 || match.away_score > 0 || (match.match_sets?.length ?? 0) > 0;
}

export function isIncludedForTeam(match: Match, teamId: string): boolean {
  return match.match_teams?.find((row) => row.team_id === teamId)?.included_in_stats ?? true;
}

export function teamScore(match: Match, teamName: string): { own: number; opponent: number } | null {
  const side = teamSide(match, teamName);
  if (!side) return null;
  return side === "home"
    ? { own: match.home_score, opponent: match.away_score }
    : { own: match.away_score, opponent: match.home_score };
}

export function teamResult(match: Match, teamName: string): TeamResult | null {
  const score = teamScore(match, teamName);
  if (!score || !hasRecordedResult(match)) return null;
  if (score.own === score.opponent) return "draw";
  return score.own > score.opponent ? "win" : "loss";
}

export function pointBalance(match: Match, teamName: string): MatchPointBalance {
  const side = teamSide(match, teamName);
  const sets = [...(match.match_sets ?? [])].sort((a, b) => a.set_number - b.set_number);
  if (!side || sets.length === 0) {
    return { pointsFor: 0, pointsAgainst: 0, difference: 0, hasPointData: false };
  }

  const totals = sets.reduce(
    (sum, set) => ({
      pointsFor: sum.pointsFor + (side === "home" ? set.home_points : set.away_points),
      pointsAgainst: sum.pointsAgainst + (side === "home" ? set.away_points : set.home_points),
    }),
    { pointsFor: 0, pointsAgainst: 0 },
  );

  return {
    ...totals,
    difference: totals.pointsFor - totals.pointsAgainst,
    hasPointData: true,
  };
}

export function setFlow(match: Match, teamName: string): SetFlowResult[] {
  const side = teamSide(match, teamName);
  if (!side) return [];
  return [...(match.match_sets ?? [])]
    .sort((a, b) => a.set_number - b.set_number)
    .map((set) => {
      const own = side === "home" ? set.home_points : set.away_points;
      const opponent = side === "home" ? set.away_points : set.home_points;
      if (own === opponent) return "G";
      return own > opponent ? "W" : "V";
    });
}

export function performanceLabel(ownSets: number, opponentSets: number): string {
  if (ownSets + opponentSets === 0) return "Gepland";
  if (ownSets === 4 || (ownSets === 3 && opponentSets <= 1)) return "Uitmuntend";
  if (ownSets > opponentSets) return "Goed";
  if (ownSets === opponentSets) return "Matig";
  if (ownSets > 0) return "Slecht";
  return "Dramatisch";
}

function formLetter(result: TeamResult): "W" | "G" | "V" {
  if (result === "win") return "W";
  if (result === "draw") return "G";
  return "V";
}

export function buildTeamSeasonSummary(matches: Match[], teamName: string, teamId: string): TeamSeasonSummary {
  const played = matches
    .filter((match) => isIncludedForTeam(match, teamId) && hasRecordedResult(match) && teamSide(match, teamName))
    .sort((a, b) => a.match_date.localeCompare(b.match_date) || (a.match_time ?? "").localeCompare(b.match_time ?? ""));

  const summary: TeamSeasonSummary = {
    played: played.length,
    wins: 0,
    draws: 0,
    losses: 0,
    setsFor: 0,
    setsAgainst: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    form: [],
    streak: null,
    bestMatch: null,
    worstMatch: null,
  };

  for (const match of played) {
    const result = teamResult(match, teamName);
    const score = teamScore(match, teamName);
    const opponent = opponentFor(match, teamName);
    if (!result || !score || !opponent) continue;

    if (result === "win") summary.wins += 1;
    else if (result === "draw") summary.draws += 1;
    else summary.losses += 1;
    summary.form.push(formLetter(result));
    summary.setsFor += score.own;
    summary.setsAgainst += score.opponent;

    const balance = pointBalance(match, teamName);
    summary.pointsFor += balance.pointsFor;
    summary.pointsAgainst += balance.pointsAgainst;
    if (balance.hasPointData) {
      const highlight = {
        match,
        opponent,
        score: `${score.own}–${score.opponent}`,
        difference: balance.difference,
      };
      if (!summary.bestMatch || highlight.difference > summary.bestMatch.difference) summary.bestMatch = highlight;
      if (!summary.worstMatch || highlight.difference < summary.worstMatch.difference) summary.worstMatch = highlight;
    }
  }

  const latest = summary.form.at(-1);
  if (latest) {
    let length = 0;
    for (let index = summary.form.length - 1; index >= 0 && summary.form[index] === latest; index -= 1) length += 1;
    summary.streak = { result: latest, length };
  }
  summary.form = summary.form.slice(-5);

  return summary;
}
