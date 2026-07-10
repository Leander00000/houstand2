import type { Match } from "@/domain/models";
import { hasRecordedResult, opponentFor, pointBalance, setFlow, teamScore } from "@/features/team-insights/matchMetrics";
import type { DetailedStanding } from "@/features/team-insights/standings";

export interface CommonOpponentRow {
  opponent: string;
  position: number | null;
  opponentMatch: Match;
  ourMatch: Match | null;
  opponentScore: string;
  ourScore: string | null;
  opponentPointDifference: number;
  ourPointDifference: number | null;
  setDifference: number | null;
  pointDifference: number | null;
}

export function commonOpponentComparisons(
  matches: Match[],
  selectedOpponent: string,
  teamName: string,
  standings: DetailedStanding[],
): CommonOpponentRow[] {
  const positionByTeam = new Map(standings.map((row) => [row.team, row.position]));
  const selectedMatches = matches
    .filter(hasRecordedResult)
    .filter((match) => match.home_team === selectedOpponent || match.away_team === selectedOpponent)
    .sort((a, b) => a.match_date.localeCompare(b.match_date));
  const ourMatches = matches
    .filter(hasRecordedResult)
    .filter((match) => match.home_team === teamName || match.away_team === teamName)
    .sort((a, b) => a.match_date.localeCompare(b.match_date));
  const encounters = new Map<string, number>();

  return selectedMatches.flatMap((opponentMatch) => {
    const commonOpponent = opponentFor(opponentMatch, selectedOpponent);
    if (!commonOpponent || commonOpponent === teamName) return [];
    const occurrence = encounters.get(commonOpponent) ?? 0;
    encounters.set(commonOpponent, occurrence + 1);
    const ourMatch = ourMatches.filter(
      (match) => match.home_team === commonOpponent || match.away_team === commonOpponent,
    )[occurrence] ?? null;
    const selectedScore = teamScore(opponentMatch, selectedOpponent);
    const ours = ourMatch ? teamScore(ourMatch, teamName) : null;
    if (!selectedScore) return [];
    const selectedPoints = pointBalance(opponentMatch, selectedOpponent);
    const ourPoints = ourMatch ? pointBalance(ourMatch, teamName) : null;

    return [{
      opponent: commonOpponent,
      position: positionByTeam.get(commonOpponent) ?? null,
      opponentMatch,
      ourMatch,
      opponentScore: `${selectedScore.own}–${selectedScore.opponent}`,
      ourScore: ours ? `${ours.own}–${ours.opponent}` : null,
      opponentPointDifference: selectedPoints.difference,
      ourPointDifference: ourPoints?.hasPointData ? ourPoints.difference : null,
      setDifference: ours ? (ours.own - ours.opponent) - (selectedScore.own - selectedScore.opponent) : null,
      pointDifference: ourPoints?.hasPointData && selectedPoints.hasPointData
        ? ourPoints.difference - selectedPoints.difference
        : null,
    }];
  });
}

export function opponentSummary(matches: Match[], opponent: string, standings: DetailedStanding[]) {
  const played = matches.filter(hasRecordedResult).filter(
    (match) => match.home_team === opponent || match.away_team === opponent,
  );
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let setsFor = 0;
  let setsAgainst = 0;
  let pointsFor = 0;
  let pointsAgainst = 0;
  for (const match of played) {
    const score = teamScore(match, opponent);
    if (!score) continue;
    setsFor += score.own;
    setsAgainst += score.opponent;
    if (score.own > score.opponent) wins += 1;
    else if (score.own < score.opponent) losses += 1;
    else draws += 1;
    const points = pointBalance(match, opponent);
    pointsFor += points.pointsFor;
    pointsAgainst += points.pointsAgainst;
  }
  const standing = standings.find((row) => row.team === opponent);
  return { played: played.length, wins, draws, losses, setsFor, setsAgainst, pointsFor, pointsAgainst, standing };
}

export function flowLabel(match: Match, teamName: string): string {
  const flow = setFlow(match, teamName);
  return flow.length ? flow.join(" ") : "–";
}
