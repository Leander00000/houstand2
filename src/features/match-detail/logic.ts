import type { Match, PlayerRole } from "@/domain/models";
import type {
  EditableLineupPosition,
  EditableLineupSet,
  LineupValidation,
  MatchPlayer,
  OpponentPreviewData,
  PlayingSystem,
  PresenceByPlayer,
  StoredLineupRow,
  StoredSetConfig,
} from "@/features/match-detail/types";
import {
  computeReadinessForPlayers,
  getReadinessPositions,
  readinessRoleLabels,
  type MatchReadiness,
} from "@/features/team-insights/readiness";

const roleLabels = readinessRoleLabels;

export function getPositionRoles(system: PlayingSystem, hasLibero: boolean): PlayerRole[] {
  return getReadinessPositions(system, hasLibero);
}

function rolePriority(player: MatchPlayer, role: PlayerRole): number | null {
  const priorities = player.roles.filter((option) => option.role === role).map((option) => option.priority);
  return priorities.length > 0 ? Math.min(...priorities) : null;
}

export function canPlayRole(player: MatchPlayer, role: PlayerRole): boolean {
  return rolePriority(player, role) !== null;
}

export function createEmptyLineupSet(
  setNumber: number,
  playingSystem: PlayingSystem,
  hasLibero: boolean,
): EditableLineupSet {
  return {
    setNumber,
    playingSystem,
    hasLibero,
    positions: getPositionRoles(playingSystem, hasLibero).map((role, positionIndex) => ({
      positionIndex,
      role,
      playerId: null,
    })),
  };
}

export function buildEditableLineups(
  defaultSetCount: number,
  defaultSystem: PlayingSystem,
  defaultHasLibero: boolean,
  storedLineups: StoredLineupRow[],
  storedConfigs: StoredSetConfig[],
): EditableLineupSet[] {
  const highestStoredSet = Math.max(
    0,
    ...storedLineups.map((row) => row.set_number),
    ...storedConfigs.map((row) => row.set_number),
  );
  const setCount = Math.min(5, Math.max(1, defaultSetCount, highestStoredSet));

  return Array.from({ length: setCount }, (_, index) => {
    const setNumber = index + 1;
    const rows = storedLineups.filter((row) => row.set_number === setNumber);
    const config = storedConfigs.find((row) => row.set_number === setNumber);
    const inferredSystem: PlayingSystem = rows.some((row) => row.role === "D") ? "SD" : defaultSystem;
    const playingSystem = config?.playing_system ?? inferredSystem;
    const hasLibero = config?.has_libero ?? (rows.some((row) => row.role === "L") || defaultHasLibero);
    const empty = createEmptyLineupSet(setNumber, playingSystem, hasLibero);

    return {
      ...empty,
      positions: empty.positions.map((position) => {
        const existing = rows.find((row) => row.position_index === position.positionIndex);
        return { ...position, playerId: existing?.player_id ?? null };
      }),
    };
  });
}

interface CandidateAssignment {
  positions: EditableLineupPosition[];
  score: number;
}

function assignSet(
  players: MatchPlayer[],
  roles: PlayerRole[],
  usedCount: Map<string, number>,
  minFemale: number,
): CandidateAssignment | null {
  const candidatesByIndex = roles.map((role, positionIndex) => ({
    positionIndex,
    role,
    players: players
      .filter((player) => canPlayRole(player, role))
      .sort((left, right) => {
        const usageDifference = (usedCount.get(left.id) ?? 0) - (usedCount.get(right.id) ?? 0);
        if (usageDifference !== 0) return usageDifference;
        const priorityDifference = (rolePriority(left, role) ?? 9) - (rolePriority(right, role) ?? 9);
        return priorityDifference || left.name.localeCompare(right.name, "nl");
      }),
  })).sort((left, right) => left.players.length - right.players.length || left.positionIndex - right.positionIndex);

  if (candidatesByIndex.some((position) => position.players.length === 0)) return null;

  let best: CandidateAssignment | null = null;
  const chosen = new Set<string>();
  const assigned = new Map<number, MatchPlayer>();

  function search(index: number, score: number) {
    if (best && score >= best.score) return;
    if (index === candidatesByIndex.length) {
      const femaleOnCourt = [...assigned.entries()]
        .filter(([positionIndex]) => positionIndex < 6)
        .filter(([, player]) => player.gender === "V").length;
      if (femaleOnCourt < minFemale) return;
      best = {
        score,
        positions: roles.map((role, positionIndex) => ({
          positionIndex,
          role,
          playerId: assigned.get(positionIndex)?.id ?? null,
        })),
      };
      return;
    }

    const position = candidatesByIndex[index];
    for (const player of position.players) {
      if (chosen.has(player.id)) continue;
      chosen.add(player.id);
      assigned.set(position.positionIndex, player);
      const usage = usedCount.get(player.id) ?? 0;
      const priority = rolePriority(player, position.role) ?? 3;
      search(index + 1, score + usage * 100 + (priority - 1) * 8);
      assigned.delete(position.positionIndex);
      chosen.delete(player.id);
    }
  }

  search(0, 0);
  return best;
}

export function generateAutomaticLineups(
  presentPlayers: MatchPlayer[],
  configurations: Array<Pick<EditableLineupSet, "setNumber" | "playingSystem" | "hasLibero">>,
  minFemale: number,
): { sets: EditableLineupSet[]; error?: string } {
  if (presentPlayers.length < 6) {
    return { sets: [], error: "Minimaal 6 aanwezige spelers nodig." };
  }

  const usedCount = new Map<string, number>();
  const sets: EditableLineupSet[] = [];

  for (const config of configurations) {
    const roles = getPositionRoles(config.playingSystem, config.hasLibero);
    const assignment = assignSet(presentPlayers, roles, usedCount, minFemale);
    if (!assignment) {
      const missing = [...new Set(roles)].filter((role) => presentPlayers.filter((player) => canPlayRole(player, role)).length < roles.filter((candidate) => candidate === role).length);
      const reason = missing.length > 0
        ? `Onvoldoende bezetting voor ${missing.map((role) => roleLabels[role]).join(", ")}.`
        : `Geen geldige combinatie gevonden met minimaal ${minFemale} vrouwen op het veld.`;
      return { sets: [], error: `Set ${config.setNumber}: ${reason}` };
    }

    for (const position of assignment.positions) {
      if (position.playerId) usedCount.set(position.playerId, (usedCount.get(position.playerId) ?? 0) + 1);
    }
    sets.push({ ...config, positions: assignment.positions });
  }

  return { sets };
}

export function validateLineupSet(
  set: EditableLineupSet,
  players: MatchPlayer[],
  minFemale: number,
): LineupValidation {
  const assigned = set.positions.filter((position) => position.playerId !== null);
  const complete = assigned.length === set.positions.length;
  if (!complete) return { valid: false, complete: false, errors: [], warnings: [] };

  const errors: string[] = [];
  const warnings: string[] = [];
  const playerById = new Map(players.map((player) => [player.id, player]));
  const playerIds = assigned.map((position) => position.playerId as string);
  if (new Set(playerIds).size !== playerIds.length) errors.push("Dezelfde speler staat op meerdere posities.");

  const femaleOnCourt = assigned
    .filter((position) => position.positionIndex < 6)
    .filter((position) => playerById.get(position.playerId as string)?.gender === "V").length;
  if (femaleOnCourt < minFemale) warnings.push(`Te weinig vrouwen op het veld (${femaleOnCourt}/${minFemale}).`);

  for (const position of assigned) {
    const player = playerById.get(position.playerId as string);
    if (player && !canPlayRole(player, position.role)) {
      warnings.push(`${player.name} heeft ${roleLabels[position.role]} niet als ingestelde positie.`);
    }
  }

  return { valid: errors.length === 0, complete, errors, warnings: [...new Set(warnings)] };
}

export function computeMatchReadiness(
  players: MatchPlayer[],
  presence: PresenceByPlayer,
  config: { playingSystem: PlayingSystem; hasLibero: boolean; minFemale: number; teamNames: string[] },
): MatchReadiness {
  return computeReadinessForPlayers(players, (playerId) => presence[playerId], config);
}

function matchWasPlayed(match: Match): boolean {
  return match.home_score > 0 || match.away_score > 0;
}

function resultFor(match: Match, teamName: string): "win" | "loss" | "draw" {
  const home = match.home_team === teamName;
  const own = home ? match.home_score : match.away_score;
  const other = home ? match.away_score : match.home_score;
  return own > other ? "win" : own < other ? "loss" : "draw";
}

export function computeOpponentPreview(
  matches: Match[],
  currentMatch: Match,
  ownTeamName: string,
  opponent: string,
): OpponentPreviewData {
  const priorPoolMatches = matches.filter((match) => match.match_date < currentMatch.match_date && matchWasPlayed(match));
  const opponentMatches = priorPoolMatches.filter((match) => match.home_team === opponent || match.away_team === opponent);
  const headToHead = opponentMatches.filter((match) => match.home_team === ownTeamName || match.away_team === ownTeamName);
  let wins = 0;
  let losses = 0;
  let draws = 0;
  let setsFor = 0;
  let setsAgainst = 0;
  let pointsFor = 0;
  let pointsAgainst = 0;
  const perSet = Array.from({ length: 5 }, (_, index) => ({ setNumber: index + 1, won: 0, lost: 0 }));

  for (const match of opponentMatches) {
    const home = match.home_team === opponent;
    const ownSets = home ? match.home_score : match.away_score;
    const otherSets = home ? match.away_score : match.home_score;
    setsFor += ownSets;
    setsAgainst += otherSets;
    const result = resultFor(match, opponent);
    if (result === "win") wins += 1;
    else if (result === "loss") losses += 1;
    else draws += 1;

    for (const set of match.match_sets ?? []) {
      const ownPoints = home ? set.home_points : set.away_points;
      const otherPoints = home ? set.away_points : set.home_points;
      pointsFor += ownPoints;
      pointsAgainst += otherPoints;
      const row = perSet[set.set_number - 1];
      if (!row) continue;
      if (ownPoints > otherPoints) row.won += 1;
      else if (ownPoints < otherPoints) row.lost += 1;
    }
  }

  const standings = new Map<string, number>();
  for (const match of priorPoolMatches) {
    standings.set(match.home_team, (standings.get(match.home_team) ?? 0) + match.home_score);
    standings.set(match.away_team, (standings.get(match.away_team) ?? 0) + match.away_score);
  }
  const ranked = [...standings.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "nl"));
  const positionIndex = ranked.findIndex(([name]) => name === opponent);
  const recent = [...opponentMatches].sort((left, right) => right.match_date.localeCompare(left.match_date)).slice(0, 3);
  const recentResults = recent.map((match) => resultFor(match, opponent));
  const summary: string[] = [];
  if (opponentMatches.length > 0) {
    const winPercentage = Math.round((wins / opponentMatches.length) * 100);
    summary.push(`${opponent} won ${winPercentage}% van de wedstrijden vóór deze ontmoeting (${wins}-${losses}-${draws}).`);
    if (positionIndex >= 0) summary.push(`Voorafgaand aan deze wedstrijd stond de tegenstander ${positionIndex + 1}e van ${ranked.length} teams.`);
    if (recent.length > 0) {
      const recentWins = recentResults.filter((result) => result === "win").length;
      summary.push(`Recente vorm: ${recentWins} winst in de laatste ${recent.length} wedstrijd${recent.length === 1 ? "" : "en"}.`);
    }
  }
  summary.push(headToHead.length > 0
    ? `Onderling waren er al ${headToHead.length} eerdere ontmoeting${headToHead.length === 1 ? "" : "en"} dit seizoen.`
    : "Onderling was er vóór deze wedstrijd nog geen ontmoeting dit seizoen.");

  return {
    played: opponentMatches.length,
    wins,
    losses,
    draws,
    setsFor,
    setsAgainst,
    pointsFor,
    pointsAgainst,
    position: positionIndex >= 0 ? positionIndex + 1 : null,
    teamCount: ranked.length,
    recent,
    headToHead,
    perSet,
    summary,
  };
}

export function opponentForMatch(match: Match, ownTeamName: string): string {
  return match.home_team === ownTeamName ? match.away_team : match.home_team;
}

export function isHomeMatch(match: Match, ownTeamName: string): boolean {
  return match.home_team === ownTeamName;
}
