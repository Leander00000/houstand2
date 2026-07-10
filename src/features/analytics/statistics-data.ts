import { buildStandings } from "@/lib/matches";
import type { AnalyticsContext } from "@/features/analytics/types";
import {
  countedMatches,
  opponentName,
  ownMatchScore,
  percent,
  played,
  round,
  teamSets,
} from "@/features/analytics/match-utils";

function competitionPoints(ownSets: number, opponentSets: number, setCount: number): number {
  if (setCount !== 5) return ownSets;
  if (ownSets <= opponentSets) return ownSets;
  return opponentSets === 2 ? ownSets : ownSets + 1;
}

function calculateStatisticsData(context: AnalyticsContext) {
  const counted = countedMatches(context.teamMatches, context.teamId);
  const finished = counted.filter(played);
  const matchResults = [
    {
      name: "Winst",
      count: finished.filter((match) => {
        const [own, opponent] = ownMatchScore(match, context.teamName);
        return own > opponent;
      }).length,
      fill: "#22c55e",
    },
    {
      name: "Gelijk",
      count: finished.filter((match) => {
        const [own, opponent] = ownMatchScore(match, context.teamName);
        return own === opponent;
      }).length,
      fill: "#38bdf8",
    },
    {
      name: "Verlies",
      count: finished.filter((match) => {
        const [own, opponent] = ownMatchScore(match, context.teamName);
        return own < opponent;
      }).length,
      fill: "#ef4444",
    },
  ];

  let currentPoints = 0;
  for (const match of finished) {
    const [own, opponent] = ownMatchScore(match, context.teamName);
    currentPoints += competitionPoints(own, opponent, context.setCount);
  }
  const remaining = counted.length - finished.length;
  const scenario = {
    current: currentPoints,
    played: finished.length,
    remaining,
    worst: currentPoints,
    realistic: currentPoints + Math.round(remaining * 2),
    best: currentPoints + remaining * 4,
  };

  const setWinLoss = [1, 2, 3, 4, 5]
    .map((setNumber) => {
      let wins = 0;
      let losses = 0;
      for (const match of finished) {
        const set = teamSets(match, context.teamName).find((item) => item.number === setNumber);
        if (!set) continue;
        if (set.own > set.opponent) wins += 1;
        else losses += 1;
      }
      return { set: `Set ${setNumber}`, wins, losses, winRate: percent(wins, wins + losses) };
    })
    .filter((row) => row.wins + row.losses > 0);

  const allSets = finished.flatMap((match) => teamSets(match, context.teamName));
  const closeWins = allSets.filter((set) => set.own > set.opponent && set.own - set.opponent <= 3).length;
  const closeLosses = allSets.filter((set) => set.own < set.opponent && set.opponent - set.own <= 3).length;
  const blowoutWins = allSets.filter((set) => set.own - set.opponent >= 8).length;
  const blowoutLosses = allSets.filter((set) => set.opponent - set.own >= 8).length;
  const closeBlowout = {
    total: allSets.length,
    closeWins,
    closeLosses,
    blowoutWins,
    blowoutLosses,
  };

  const setDifference: { label: string; difference: number; average: number | null }[] = [];
  finished.forEach((match, matchIndex) => {
    teamSets(match, context.teamName).forEach((set) => {
      const difference = set.own - set.opponent;
      setDifference.push({ label: `${matchIndex + 1}.${set.number}`, difference, average: null });
    });
  });
  setDifference.forEach((row, index) => {
    if (index < 3) return;
    const window = setDifference.slice(index - 3, index + 1);
    row.average = round(window.reduce((sum, item) => sum + item.difference, 0) / window.length);
  });

  const standings = buildStandings(context.poolMatches, context.setCount);
  const positions = new Map(standings.map((row) => [row.team, row.position]));
  const opponentPosition = { played: [] as number[], upcoming: [] as number[] };
  for (const match of counted) {
    const position = positions.get(opponentName(match, context.teamName));
    if (!position) continue;
    (played(match) ? opponentPosition.played : opponentPosition.upcoming).push(position);
  }
  const average = (values: number[]) =>
    values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length, 2) : 0;
  const averageOpponentPosition = [
    { name: "Al gespeeld", average: average(opponentPosition.played), fill: "#38bdf8" },
    { name: "Nog te spelen", average: average(opponentPosition.upcoming), fill: "#ef4444" },
  ];

  const pointsPerSet = [1, 2, 3, 4, 5]
    .map((setNumber) => {
      const values = finished
        .map((match) => teamSets(match, context.teamName).find((set) => set.number === setNumber))
        .filter((set) => Boolean(set));
      return {
        set: `${setNumber}`,
        own: values.length ? round(values.reduce((sum, set) => sum + (set?.own ?? 0), 0) / values.length) : 0,
        opponent: values.length
          ? round(values.reduce((sum, set) => sum + (set?.opponent ?? 0), 0) / values.length)
          : 0,
      };
    })
    .filter((row) => row.own > 0 || row.opponent > 0);

  const strength = new Map<string, { won: number; total: number }>();
  for (const match of context.poolMatches.filter(played)) {
    const total = match.home_score + match.away_score;
    const home = strength.get(match.home_team) ?? { won: 0, total: 0 };
    const away = strength.get(match.away_team) ?? { won: 0, total: 0 };
    home.won += match.home_score;
    home.total += total;
    away.won += match.away_score;
    away.total += total;
    strength.set(match.home_team, home);
    strength.set(match.away_team, away);
  }
  const strengthOf = (team: string) => {
    const row = strength.get(team);
    return row && row.total > 0 ? row.won / row.total : 0.5;
  };
  const ownStrength = strengthOf(context.teamName);
  const performanceIndex = finished.map((match) => {
    const [ownSets, opponentSets] = ownMatchScore(match, context.teamName);
    const sets = teamSets(match, context.teamName);
    const setTotal = ownSets + opponentSets;
    const pointDifference = sets.reduce((sum, set) => sum + set.own - set.opponent, 0);
    const pointTotal = sets.reduce((sum, set) => sum + set.own + set.opponent, 0);
    const performance = setTotal
      ? round(((ownSets - opponentSets) / setTotal) * 0.7 + (pointTotal ? pointDifference / pointTotal : 0) * 0.3, 2)
      : 0;
    const opponent = opponentName(match, context.teamName);
    return {
      strength: round(strengthOf(opponent) - ownStrength, 2),
      performance,
      opponent,
    };
  });

  return {
    matchResults,
    scenario,
    setWinLoss,
    closeBlowout,
    setDifference,
    averageOpponentPosition,
    pointsPerSet,
    performanceIndex,
  };
}

const statisticsCache = new WeakMap<AnalyticsContext, ReturnType<typeof calculateStatisticsData>>();

export function buildStatisticsData(context: AnalyticsContext): ReturnType<typeof calculateStatisticsData> {
  const cached = statisticsCache.get(context);
  if (cached) return cached;
  const calculated = calculateStatisticsData(context);
  statisticsCache.set(context, calculated);
  return calculated;
}
