import type { Match, StandingRow } from "@/domain/models";

export function isPlayed(match: Match, today: string): boolean {
  return match.match_date < today || match.home_score > 0 || match.away_score > 0;
}

export function resultForTeam(match: Match, teamName: string): "win" | "draw" | "loss" | null {
  const isHome = match.home_team === teamName;
  const isAway = match.away_team === teamName;
  if (!isHome && !isAway) return null;

  const own = isHome ? match.home_score : match.away_score;
  const opponent = isHome ? match.away_score : match.home_score;
  if (own === opponent) return "draw";
  return own > opponent ? "win" : "loss";
}

export function buildStandings(matches: Match[], competitionSetCount = 4): StandingRow[] {
  const stats = new Map<string, Omit<StandingRow, "position" | "setDifference">>();

  const get = (team: string) => {
    const existing = stats.get(team);
    if (existing) return existing;
    const created = {
      team,
      played: 0,
      won: 0,
      drawn: 0,
      lost: 0,
      points: 0,
      setsFor: 0,
      setsAgainst: 0,
    };
    stats.set(team, created);
    return created;
  };

  for (const match of matches) {
    if (match.home_score === 0 && match.away_score === 0) continue;
    const home = get(match.home_team);
    const away = get(match.away_team);
    home.played += 1;
    away.played += 1;
    home.setsFor += match.home_score;
    home.setsAgainst += match.away_score;
    away.setsFor += match.away_score;
    away.setsAgainst += match.home_score;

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

    if (competitionSetCount === 5) {
      const winner = match.home_score > match.away_score ? home : away;
      const loser = winner === home ? away : home;
      const losingSets = Math.min(match.home_score, match.away_score);
      winner.points += 4 - losingSets;
      loser.points += losingSets;
    } else {
      home.points += match.home_score;
      away.points += match.away_score;
    }
  }

  return [...stats.values()]
    .map((row) => ({ ...row, setDifference: row.setsFor - row.setsAgainst, position: 0 }))
    .sort((a, b) => b.points - a.points || b.setDifference - a.setDifference || b.setsFor - a.setsFor)
    .map((row, index) => ({ ...row, position: index + 1 }));
}
