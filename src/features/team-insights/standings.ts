import type { Match, StandingRow } from "@/domain/models";
import { hasRecordedResult } from "@/features/team-insights/matchMetrics";

export type StandingsSort = "points" | "performance" | "pointsFor" | "played";

export interface DetailedStanding extends StandingRow {
  pointsFor: number;
  pointsAgainst: number;
  pointDifference: number;
  performance: number;
}

interface MutableStanding extends Omit<DetailedStanding, "position" | "performance" | "setDifference" | "pointDifference"> {
  performanceSamples: number[];
}

function competitionPoints(homeScore: number, awayScore: number, setCount: number): [number, number] {
  if (setCount !== 5) return [homeScore, awayScore];
  if (homeScore === awayScore) return [homeScore, awayScore];
  const losingSets = Math.min(homeScore, awayScore);
  const winnerPoints = 4 - losingSets;
  return homeScore > awayScore ? [winnerPoints, losingSets] : [losingSets, winnerPoints];
}

export function buildDetailedStandings(matches: Match[], setCount = 4): DetailedStanding[] {
  const played = matches.filter(hasRecordedResult);
  const rows = new Map<string, MutableStanding>();
  const getRow = (team: string): MutableStanding => {
    const existing = rows.get(team);
    if (existing) return existing;
    const row: MutableStanding = {
      team,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      points: 0,
      setsFor: 0,
      setsAgainst: 0,
      pointsFor: 0,
      pointsAgainst: 0,
      performanceSamples: [],
    };
    rows.set(team, row);
    return row;
  };

  for (const match of played) {
    const home = getRow(match.home_team);
    const away = getRow(match.away_team);
    home.played += 1;
    away.played += 1;
    home.setsFor += match.home_score;
    home.setsAgainst += match.away_score;
    away.setsFor += match.away_score;
    away.setsAgainst += match.home_score;
    const [homePoints, awayPoints] = competitionPoints(match.home_score, match.away_score, setCount);
    home.points += homePoints;
    away.points += awayPoints;

    if (match.home_score > match.away_score) {
      home.won += 1;
      away.lost += 1;
    } else if (match.home_score < match.away_score) {
      away.won += 1;
      home.lost += 1;
    } else {
      home.drawn += 1;
      away.drawn += 1;
    }

    for (const set of match.match_sets ?? []) {
      home.pointsFor += set.home_points;
      home.pointsAgainst += set.away_points;
      away.pointsFor += set.away_points;
      away.pointsAgainst += set.home_points;
    }
  }

  const setWinRates = new Map(
    [...rows.values()].map((row) => [row.team, (row.setsFor + row.setsAgainst) > 0 ? row.setsFor / (row.setsFor + row.setsAgainst) : 0.5]),
  );
  for (const match of played) {
    const totalSets = match.home_score + match.away_score;
    if (!totalSets) continue;
    const homePointTotal = (match.match_sets ?? []).reduce((sum, set) => sum + set.home_points, 0);
    const awayPointTotal = (match.match_sets ?? []).reduce((sum, set) => sum + set.away_points, 0);
    const totalPoints = homePointTotal + awayPointTotal;
    const setRatio = (match.home_score - match.away_score) / totalSets;
    const pointRatio = totalPoints ? (homePointTotal - awayPointTotal) / totalPoints : 0;
    const raw = setRatio * 0.5 + pointRatio * 0.2;
    getRow(match.home_team).performanceSamples.push(raw * (1 + (setWinRates.get(match.away_team) ?? 0.5)));
    getRow(match.away_team).performanceSamples.push(-raw * (1 + (setWinRates.get(match.home_team) ?? 0.5)));
  }

  const averages = [...rows.values()].map((row) => row.performanceSamples.length
    ? row.performanceSamples.reduce((sum, sample) => sum + sample, 0) / row.performanceSamples.length
    : 0);
  const min = averages.length ? Math.min(...averages) : 0;
  const max = averages.length ? Math.max(...averages) : 0;
  const range = max - min || 1;

  return [...rows.values()]
    .map((row) => {
      const average = row.performanceSamples.length
        ? row.performanceSamples.reduce((sum, sample) => sum + sample, 0) / row.performanceSamples.length
        : 0;
      return {
        team: row.team,
        played: row.played,
        won: row.won,
        drawn: row.drawn,
        lost: row.lost,
        points: row.points,
        setsFor: row.setsFor,
        setsAgainst: row.setsAgainst,
        pointsFor: row.pointsFor,
        pointsAgainst: row.pointsAgainst,
        setDifference: row.setsFor - row.setsAgainst,
        pointDifference: row.pointsFor - row.pointsAgainst,
        performance: Math.round(((average - min) / range) * 100),
        position: 0,
      };
    })
    .sort((a, b) => b.points - a.points || b.setDifference - a.setDifference || b.pointDifference - a.pointDifference || b.setsFor - a.setsFor)
    .map((row, index) => ({ ...row, position: index + 1 }));
}

export function sortStandings(rows: DetailedStanding[], sort: StandingsSort): DetailedStanding[] {
  return [...rows].sort((a, b) => {
    if (sort === "performance") return b.performance - a.performance || a.position - b.position;
    if (sort === "pointsFor") return b.pointsFor - a.pointsFor || a.position - b.position;
    if (sort === "played") return b.played - a.played || a.position - b.position;
    return a.position - b.position;
  });
}
