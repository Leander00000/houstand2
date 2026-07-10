import type { Match, PlayerMembership } from "@/domain/models";
import type { LineupRow } from "@/data/queries";
import { hasRecordedResult, isIncludedForTeam, pointBalance, teamResult, teamScore } from "@/features/team-insights/matchMetrics";

export interface PlayerImpact {
  pointDelta: number;
  winRateDelta: number;
  setsPlayed: number;
}

export interface PredictionFactor {
  label: string;
  value: number;
  description: string;
}

export interface MatchPrediction {
  winProbability: number;
  expectedScore: string;
  expectedPointDifference: number;
  confidence: "hoog" | "gemiddeld" | "laag";
  factors: PredictionFactor[];
  history: { wins: number; draws: number; losses: number };
}

interface SetSample {
  difference: number;
  won: boolean;
  players: Set<string>;
}

export function computePlayerImpacts(
  memberships: PlayerMembership[],
  matches: Match[],
  lineups: LineupRow[],
  teamName: string,
  teamId: string,
): Record<string, PlayerImpact> {
  const teamMatches = matches.filter(
    (match) => isIncludedForTeam(match, teamId) && hasRecordedResult(match) && (match.home_team === teamName || match.away_team === teamName),
  );
  const teamMatchIds = new Set(teamMatches.map((match) => match.id));
  const playersBySet = new Map<string, Set<string>>();
  for (const row of lineups) {
    if (!teamMatchIds.has(row.match_id)) continue;
    const key = `${row.match_id}:${row.set_number}`;
    const players = playersBySet.get(key) ?? new Set<string>();
    players.add(row.player_id);
    playersBySet.set(key, players);
  }

  const samples: SetSample[] = [];
  for (const match of teamMatches) {
    const home = match.home_team === teamName;
    for (const set of match.match_sets ?? []) {
      const own = home ? set.home_points : set.away_points;
      const opponent = home ? set.away_points : set.home_points;
      samples.push({
        difference: own - opponent,
        won: own > opponent,
        players: playersBySet.get(`${match.id}:${set.set_number}`) ?? new Set<string>(),
      });
    }
  }

  return Object.fromEntries(memberships.map((membership) => {
    const withPlayer = samples.filter((sample) => sample.players.has(membership.player_id));
    const withoutPlayer = samples.filter((sample) => !sample.players.has(membership.player_id));
    if (!withPlayer.length || !withoutPlayer.length) {
      return [membership.player_id, { pointDelta: 0, winRateDelta: 0, setsPlayed: withPlayer.length }];
    }
    const average = (values: SetSample[]) => values.reduce((sum, sample) => sum + sample.difference, 0) / values.length;
    const winRate = (values: SetSample[]) => values.filter((sample) => sample.won).length / values.length;
    return [membership.player_id, {
      pointDelta: average(withPlayer) - average(withoutPlayer),
      winRateDelta: (winRate(withPlayer) - winRate(withoutPlayer)) * 100,
      setsPlayed: withPlayer.length,
    }];
  }));
}

function expectedScore(probability: number, setCount: number): string {
  if (setCount === 5) {
    if (probability >= 72) return "3–0";
    if (probability >= 58) return "3–1";
    if (probability >= 50) return "3–2";
    if (probability >= 42) return "2–3";
    if (probability >= 28) return "1–3";
    return "0–3";
  }
  if (probability >= 75) return "4–0";
  if (probability >= 58) return "3–1";
  if (probability >= 42) return "2–2";
  if (probability >= 25) return "1–3";
  return "0–4";
}

export function predictMatch(input: {
  opponent: string;
  selectedPlayerIds: Set<string>;
  memberships: PlayerMembership[];
  matches: Match[];
  impacts: Record<string, PlayerImpact>;
  teamName: string;
  teamId: string;
  setCount: number;
}): MatchPrediction {
  const { opponent, selectedPlayerIds, memberships, matches, impacts, teamName, teamId, setCount } = input;
  const ownMatches = matches
    .filter((match) => isIncludedForTeam(match, teamId) && hasRecordedResult(match))
    .filter((match) => match.home_team === teamName || match.away_team === teamName)
    .sort((a, b) => a.match_date.localeCompare(b.match_date));
  const direct = ownMatches.filter((match) => match.home_team === opponent || match.away_team === opponent);
  const history = direct.reduce((record, match) => {
    const result = teamResult(match, teamName);
    if (result === "win") record.wins += 1;
    else if (result === "draw") record.draws += 1;
    else if (result === "loss") record.losses += 1;
    return record;
  }, { wins: 0, draws: 0, losses: 0 });

  const recent = ownMatches.slice(-5);
  const recentSetBalance = recent.reduce((sum, match) => {
    const score = teamScore(match, teamName);
    return sum + (score ? score.own - score.opponent : 0);
  }, 0);
  const opponentMatches = matches.filter(hasRecordedResult).filter(
    (match) => match.home_team === opponent || match.away_team === opponent,
  );
  const opponentWins = opponentMatches.filter((match) => teamResult(match, opponent) === "win").length;
  const opponentWinRate = opponentMatches.length ? opponentWins / opponentMatches.length : 0.5;

  const selectedImpacts = memberships
    .filter((membership) => selectedPlayerIds.has(membership.player_id))
    .map((membership) => impacts[membership.player_id])
    .filter((impact): impact is PlayerImpact => Boolean(impact));
  const averagePointImpact = selectedImpacts.length
    ? selectedImpacts.reduce((sum, impact) => sum + impact.pointDelta, 0) / selectedImpacts.length
    : 0;
  const averageWinImpact = selectedImpacts.length
    ? selectedImpacts.reduce((sum, impact) => sum + impact.winRateDelta, 0) / selectedImpacts.length
    : 0;
  const activeCount = memberships.filter((membership) => membership.status === "active").length;
  const availability = activeCount ? selectedPlayerIds.size / activeCount : 0;

  const historyFactor = direct.length ? ((history.wins - history.losses) / direct.length) * 15 : 0;
  const formFactor = recent.length ? (recentSetBalance / recent.length) * 4 : 0;
  const opponentFactor = (0.5 - opponentWinRate) * 25;
  const lineupFactor = averagePointImpact * 2 + averageWinImpact * 0.12;
  const availabilityFactor = (availability - 0.75) * 16;
  const total = historyFactor + formFactor + opponentFactor + lineupFactor + availabilityFactor;
  const winProbability = Math.round(Math.max(5, Math.min(95, 50 + total * 1.8)));
  const evidence = direct.length + recent.length + opponentMatches.length + selectedImpacts.filter((impact) => impact.setsPlayed >= 3).length;
  const confidence: MatchPrediction["confidence"] = evidence >= 14 ? "hoog" : evidence >= 7 ? "gemiddeld" : "laag";
  const factors: PredictionFactor[] = [
    {
      label: "Historie tegen deze ploeg",
      value: Math.round(historyFactor * 10) / 10,
      description: direct.length ? `${history.wins}W · ${history.draws}G · ${history.losses}V in ${direct.length} duel(s)` : "Nog geen onderlinge wedstrijd",
    },
    {
      label: "Recente vorm",
      value: Math.round(formFactor * 10) / 10,
      description: recent.length ? `Setbalans ${recentSetBalance >= 0 ? "+" : ""}${recentSetBalance} over de laatste ${recent.length}` : "Nog geen vormdata",
    },
    {
      label: "Sterkte tegenstander",
      value: Math.round(opponentFactor * 10) / 10,
      description: opponentMatches.length ? `${opponentWins}/${opponentMatches.length} wedstrijden gewonnen` : "Nog geen tegenstanderdata",
    },
    {
      label: "Geselecteerde opstelling",
      value: Math.round((lineupFactor + availabilityFactor) * 10) / 10,
      description: `${selectedPlayerIds.size}/${activeCount} spelers · gem. impact ${averagePointImpact >= 0 ? "+" : ""}${averagePointImpact.toFixed(1)} punt per set`,
    },
  ];

  const directPointBalance = direct.reduce((sum, match) => sum + pointBalance(match, teamName).difference, 0);
  return {
    winProbability,
    expectedScore: expectedScore(winProbability, setCount),
    expectedPointDifference: Math.round(total * 1.5 + directPointBalance * 0.05),
    confidence,
    factors,
    history,
  };
}
