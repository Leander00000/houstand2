import { buildStandings } from "@/lib/matches";
import type { PlayerRole } from "@/domain/models";
import type { AnalyticsContext, AnalyticsPlayer } from "@/features/analytics/types";
import {
  countedMatches,
  opponentName,
  ownMatchScore,
  percent,
  played,
  round,
  teamSets,
} from "@/features/analytics/match-utils";

const roleLabels: Record<PlayerRole, string> = {
  S: "Spelverdeler",
  M: "Midden",
  B: "Buiten",
  D: "Diagonaal",
  L: "Libero",
};

interface Bucket {
  wins: number;
  total: number;
}

export interface ChemistryCell {
  firstId: string;
  secondId: string;
  played: number;
  won: number;
  rate: number;
}

export interface LineupSetResult {
  matchId: string;
  setNumber: number;
  date: string;
  opponent: string;
  won: boolean;
  ownPoints: number;
  opponentPoints: number;
}

export interface LineupAggregate {
  key: string;
  members: { playerId: string; name: string; role: string }[];
  sets: LineupSetResult[];
  wins: number;
  total: number;
}

function setKey(matchId: string, setNumber: number): string {
  return `${matchId}:${setNumber}`;
}

function firstName(player: AnalyticsPlayer): string {
  return player.name.split(" ")[0] || player.name;
}

function calculateLabData(context: AnalyticsContext) {
  const matches = countedMatches(context.teamMatches, context.teamId);
  const finished = matches.filter(played);
  const matchById = new Map(finished.map((match) => [match.id, match]));
  const playerById = new Map(context.players.map((player) => [player.id, player]));
  const setOutcomes = new Map<string, { won: boolean; difference: number; own: number; opponent: number }>();
  for (const match of finished) {
    for (const set of teamSets(match, context.teamName)) {
      setOutcomes.set(setKey(match.id, set.number), {
        won: set.own > set.opponent,
        difference: set.own - set.opponent,
        own: set.own,
        opponent: set.opponent,
      });
    }
  }

  const coverageMap = new Map<string, { primary: number; total: number }>();
  for (const lineup of context.lineups) {
    if (!matchById.has(lineup.match_id)) continue;
    const row = coverageMap.get(lineup.role) ?? { primary: 0, total: 0 };
    row.total += 1;
    if (playerById.get(lineup.player_id)?.primaryRoles.includes(lineup.role as PlayerRole)) row.primary += 1;
    coverageMap.set(lineup.role, row);
  }
  const primaryCoverage = [...coverageMap.entries()]
    .map(([role, row]) => ({
      role,
      label: roleLabels[role as PlayerRole] ?? role,
      rate: percent(row.primary, row.total),
      total: row.total,
    }))
    .sort((left, right) => left.rate - right.rate);

  const roleBuckets = new Map<string, { primary: Bucket; backup: Bucket; out: Bucket }>();
  for (const lineup of context.lineups) {
    const outcome = setOutcomes.get(setKey(lineup.match_id, lineup.set_number));
    const player = playerById.get(lineup.player_id);
    if (!outcome || !player) continue;
    const buckets = roleBuckets.get(lineup.role) ?? {
      primary: { wins: 0, total: 0 },
      backup: { wins: 0, total: 0 },
      out: { wins: 0, total: 0 },
    };
    const role = lineup.role as PlayerRole;
    const target = player.primaryRoles.includes(role)
      ? buckets.primary
      : player.backupRoles.includes(role)
        ? buckets.backup
        : buckets.out;
    target.total += 1;
    if (outcome.won) target.wins += 1;
    roleBuckets.set(lineup.role, buckets);
  }
  const roleWinRates = [...roleBuckets.entries()].map(([role, buckets]) => ({
    role,
    label: roleLabels[role as PlayerRole] ?? role,
    primary: percent(buckets.primary.wins, buckets.primary.total),
    backup: percent(buckets.backup.wins, buckets.backup.total),
    out: percent(buckets.out.wins, buckets.out.total),
    primaryTotal: buckets.primary.total,
    backupTotal: buckets.backup.total,
    outTotal: buckets.out.total,
  }));

  const finishedIds = new Set(finished.map((match) => match.id));
  const setsPerMatch = new Map(finished.map((match) => [match.id, teamSets(match, context.teamName).length]));
  const presentByMatch = new Map<string, Set<string>>();
  for (const presence of context.presence) {
    if (presence.status !== "present" || !finishedIds.has(presence.match_id)) continue;
    const set = presentByMatch.get(presence.match_id) ?? new Set<string>();
    set.add(presence.player_id);
    presentByMatch.set(presence.match_id, set);
  }
  const lineupPlayersByMatch = new Map<string, Set<string>>();
  const setsPlayedByPlayer = new Map<string, Map<string, Set<number>>>();
  const playersInSet = new Map<string, Set<string>>();
  for (const lineup of context.lineups) {
    if (!finishedIds.has(lineup.match_id)) continue;
    const matchPlayers = lineupPlayersByMatch.get(lineup.match_id) ?? new Set<string>();
    matchPlayers.add(lineup.player_id);
    lineupPlayersByMatch.set(lineup.match_id, matchPlayers);

    const perMatch = setsPlayedByPlayer.get(lineup.player_id) ?? new Map<string, Set<number>>();
    const setNumbers = perMatch.get(lineup.match_id) ?? new Set<number>();
    setNumbers.add(lineup.set_number);
    perMatch.set(lineup.match_id, setNumbers);
    setsPlayedByPlayer.set(lineup.player_id, perMatch);

    const key = setKey(lineup.match_id, lineup.set_number);
    const setPlayers = playersInSet.get(key) ?? new Set<string>();
    setPlayers.add(lineup.player_id);
    playersInSet.set(key, setPlayers);
  }

  const playtime = context.players
    .map((player) => {
      let actual = 0;
      let fair = 0;
      let matchCount = 0;
      for (const [matchId, numberOfSets] of setsPerMatch) {
        if (!numberOfSets) continue;
        const present = presentByMatch.get(matchId) ?? lineupPlayersByMatch.get(matchId) ?? new Set<string>();
        if (!present.has(player.id)) continue;
        const presentPlayers = [...present].map((id) => playerById.get(id)).filter(Boolean) as AnalyticsPlayer[];
        const femaleCount = presentPlayers.filter((item) => item.gender === "V").length;
        const maleCount = presentPlayers.filter((item) => item.gender !== "V").length;
        let femaleSlots: number;
        let maleSlots: number;
        if (femaleCount === 0 || maleCount === 0) {
          femaleSlots = femaleCount ? 6 : 0;
          maleSlots = maleCount ? 6 : 0;
        } else {
          femaleSlots = Math.min(6, Math.max(context.minFemale, 6 - maleCount));
          maleSlots = 6 - femaleSlots;
        }
        const isFemale = player.gender === "V";
        const groupCount = isFemale ? femaleCount : maleCount;
        const slots = isFemale ? femaleSlots : maleSlots;
        if (!groupCount || !slots) continue;
        fair += (numberOfSets * slots) / groupCount;
        actual += setsPlayedByPlayer.get(player.id)?.get(matchId)?.size ?? 0;
        matchCount += 1;
      }
      return {
        id: player.id,
        name: firstName(player),
        actual,
        fair: round(fair),
        ratio: fair ? Math.round((actual / fair) * 100) : 0,
        difference: round(actual - fair),
        matches: matchCount,
      };
    })
    .filter((row) => row.fair > 0)
    .sort((left, right) => right.ratio - left.ratio);

  let balance = 0;
  const momentum = finished.map((match, index) => {
    const difference = teamSets(match, context.teamName).reduce((sum, set) => sum + set.own - set.opponent, 0);
    balance += difference;
    const [own, opponent] = ownMatchScore(match, context.teamName);
    return { match: `W${index + 1}`, balance, won: own > opponent, opponent: opponentName(match, context.teamName) };
  });

  const consecutiveSets = context.players
    .map((player) => {
      const back = { wins: 0, total: 0 };
      const rested = { wins: 0, total: 0 };
      for (const match of finished) {
        const setNumbers = teamSets(match, context.teamName).map((set) => set.number);
        for (const setNumber of setNumbers) {
          if (setNumber === 1 || !playersInSet.get(setKey(match.id, setNumber))?.has(player.id)) continue;
          const outcome = setOutcomes.get(setKey(match.id, setNumber));
          if (!outcome) continue;
          const target = playersInSet.get(setKey(match.id, setNumber - 1))?.has(player.id) ? back : rested;
          target.total += 1;
          if (outcome.won) target.wins += 1;
        }
      }
      return {
        id: player.id,
        name: firstName(player),
        backRate: back.total ? percent(back.wins, back.total) : null,
        restRate: rested.total ? percent(rested.wins, rested.total) : null,
        backTotal: back.total,
        restTotal: rested.total,
        delta: back.total && rested.total ? percent(back.wins, back.total) - percent(rested.wins, rested.total) : null,
      };
    })
    .filter((row) => row.backTotal + row.restTotal >= 2)
    .sort((left, right) => (right.delta ?? -999) - (left.delta ?? -999));

  const byTime = new Map<string, { wins: number; draws: number; losses: number; totalDifference: number }>();
  for (const match of finished) {
    if (!match.match_time) continue;
    const time = match.match_time.slice(0, 5);
    const [own, opponent] = ownMatchScore(match, context.teamName);
    const row = byTime.get(time) ?? { wins: 0, draws: 0, losses: 0, totalDifference: 0 };
    if (own > opponent) row.wins += 1;
    else if (own < opponent) row.losses += 1;
    else row.draws += 1;
    row.totalDifference += own - opponent;
    byTime.set(time, row);
  }
  const timePerformance = [...byTime.entries()]
    .map(([time, row]) => {
      const total = row.wins + row.draws + row.losses;
      return {
        time,
        score: total ? Math.round(((row.wins * 3 + row.draws) / (total * 3)) * 100) : 0,
        wins: row.wins,
        draws: row.draws,
        losses: row.losses,
        averageDifference: total ? round(row.totalDifference / total) : 0,
      };
    })
    .sort((left, right) => left.time.localeCompare(right.time));

  const homeAway = ([true, false] as const).map((home) => {
    const selected = finished.filter((match) => (match.home_team === context.teamName) === home);
    let wins = 0;
    let draws = 0;
    let losses = 0;
    let pointDifference = 0;
    for (const match of selected) {
      const [own, opponent] = ownMatchScore(match, context.teamName);
      if (own > opponent) wins += 1;
      else if (own < opponent) losses += 1;
      else draws += 1;
      pointDifference += teamSets(match, context.teamName).reduce((sum, set) => sum + set.own - set.opponent, 0);
    }
    return {
      name: home ? "Thuis" : "Uit",
      wins,
      draws,
      losses,
      winRate: percent(wins, wins + losses),
      averageDifference: selected.length ? round(pointDifference / selected.length) : 0,
    };
  });

  const chemistry: ChemistryCell[] = [];
  for (const first of context.players) {
    for (const second of context.players) {
      if (first.id === second.id) continue;
      let together = 0;
      let wins = 0;
      for (const [key, setPlayers] of playersInSet) {
        if (!setPlayers.has(first.id) || !setPlayers.has(second.id)) continue;
        const outcome = setOutcomes.get(key);
        if (!outcome) continue;
        together += 1;
        if (outcome.won) wins += 1;
      }
      chemistry.push({ firstId: first.id, secondId: second.id, played: together, won: wins, rate: percent(wins, together) });
    }
  }
  const chemistryPlayerIds = new Set(chemistry.filter((cell) => cell.played > 0).flatMap((cell) => [cell.firstId, cell.secondId]));
  const chemistryPlayers = context.players.filter((player) => chemistryPlayerIds.has(player.id));

  const standings = new Map(buildStandings(context.poolMatches, context.setCount).map((row) => [row.team, row.position]));
  const setLineups = new Map<string, typeof context.lineups>();
  for (const lineup of context.lineups) {
    const key = setKey(lineup.match_id, lineup.set_number);
    const rows = setLineups.get(key) ?? [];
    rows.push(lineup);
    setLineups.set(key, rows);
  }
  const lineupGroups = new Map<string, LineupAggregate>();
  for (const [key, rows] of setLineups) {
    const [matchId, setNumberText] = key.split(":");
    const match = matchById.get(matchId);
    const outcome = setOutcomes.get(key);
    if (!match || !outcome) continue;
    const signature = rows.map((row) => `${row.player_id}:${row.role}`).sort().join("|");
    let group = lineupGroups.get(signature);
    if (!group) {
      group = {
        key: signature,
        members: [...rows]
          .sort((left, right) => left.role.localeCompare(right.role) || (playerById.get(left.player_id)?.name ?? "").localeCompare(playerById.get(right.player_id)?.name ?? ""))
          .map((row) => ({ playerId: row.player_id, name: playerById.get(row.player_id)?.name ?? "?", role: row.role })),
        sets: [],
        wins: 0,
        total: 0,
      };
      lineupGroups.set(signature, group);
    }
    group.sets.push({
      matchId,
      setNumber: Number(setNumberText),
      date: match.match_date,
      opponent: opponentName(match, context.teamName),
      won: outcome.won,
      ownPoints: outcome.own,
      opponentPoints: outcome.opponent,
    });
    group.total += 1;
    if (outcome.won) group.wins += 1;
  }
  const lineups = [...lineupGroups.values()];

  const playerImpact = context.players
    .map((player) => {
      const withPlayer = [...setOutcomes.entries()].filter(([key]) => playersInSet.get(key)?.has(player.id));
      const withoutPlayer = [...setOutcomes.entries()].filter(([key]) => {
        const players = playersInSet.get(key);
        return players && !players.has(player.id);
      });
      if (!withPlayer.length || !withoutPlayer.length) return null;
      const averageDifference = (rows: typeof withPlayer) => rows.reduce((sum, [, outcome]) => sum + outcome.difference, 0) / rows.length;
      const winRate = (rows: typeof withPlayer) => percent(rows.filter(([, outcome]) => outcome.won).length, rows.length);
      return {
        id: player.id,
        name: firstName(player),
        role: player.primaryRoles[0] ?? "?",
        pointsDelta: round(averageDifference(withPlayer) - averageDifference(withoutPlayer), 2),
        winRateDelta: round(winRate(withPlayer) - winRate(withoutPlayer), 2),
        setsPlayed: withPlayer.length,
        setsNotPlayed: withoutPlayer.length,
      };
    })
    .filter((row) => row !== null);

  const opponents = [...new Set(context.poolMatches
    .flatMap((match) => [match.home_team, match.away_team])
    .filter((name) => name !== context.teamName))]
    .sort((left, right) => left.localeCompare(right, "nl"));

  return {
    primaryCoverage,
    roleWinRates,
    playtime,
    momentum,
    consecutiveSets,
    timePerformance,
    homeAway,
    chemistry,
    chemistryPlayers,
    lineups,
    standings,
    playerImpact,
    opponents,
    finished,
  };
}

const labCache = new WeakMap<AnalyticsContext, ReturnType<typeof calculateLabData>>();

export function buildLabData(context: AnalyticsContext): ReturnType<typeof calculateLabData> {
  const cached = labCache.get(context);
  if (cached) return cached;
  const calculated = calculateLabData(context);
  labCache.set(context, calculated);
  return calculated;
}
