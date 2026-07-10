import type {
  Match,
  PlayerMembership,
  PlayerRole,
  Team,
  TeamSeasonSettings,
} from "@/domain/models";
import { buildStandings } from "@/lib/matches";

export type GenderGroup = "Dames" | "Heren" | "Gemengd";
export type AssociationMatchStatus = "upcoming" | "played" | "all";
export type AssociationMatchSide = "all" | "home" | "away";

export const ROLE_LABELS: Record<PlayerRole, string> = {
  S: "Spelverdeler",
  D: "Diagonaal",
  B: "Buitenaanvaller",
  M: "Midden",
  L: "Libero",
};

const WEEKDAYS = ["Zondag", "Maandag", "Dinsdag", "Woensdag", "Donderdag", "Vrijdag", "Zaterdag"];

function normalized(value: string | null | undefined) {
  return (value ?? "").trim().toLocaleLowerCase("nl");
}

export function naturalCompare(left: string, right: string) {
  return left.localeCompare(right, "nl", { numeric: true, sensitivity: "base" });
}

export function settingFor(team: Team): TeamSeasonSettings | null {
  return team.team_season_settings?.[0] ?? null;
}

export function teamGenderGroup(team: Team): GenderGroup {
  const source = `${settingFor(team)?.nevobo_team_name ?? ""} ${team.name}`.toUpperCase();
  const code = source.match(/\b(DS|DR|HS|HR|XR|XS)\s*\d/)?.[1]?.[0]
    ?? source.match(/\b([DHX])[SR]?\s*\d/)?.[1];
  if (code === "D") return "Dames";
  if (code === "H") return "Heren";
  return "Gemengd";
}

export interface AssociationTeamGroups {
  competition: Record<GenderGroup, Team[]>;
  recreation: Record<GenderGroup, Team[]>;
  total: number;
}

export function groupAssociationTeams(teams: Team[], search: string): AssociationTeamGroups {
  const query = normalized(search);
  const emptyGroups = (): Record<GenderGroup, Team[]> => ({ Dames: [], Heren: [], Gemengd: [] });
  const groups: AssociationTeamGroups = {
    competition: emptyGroups(),
    recreation: emptyGroups(),
    total: 0,
  };

  for (const team of teams) {
    const setting = settingFor(team);
    if (!setting) continue;
    const searchable = [team.name, setting.nevobo_team_name, setting.competitions?.name].map(normalized).join(" ");
    if (query && !searchable.includes(query)) continue;
    const type = setting.set_count === 5 ? "competition" : "recreation";
    groups[type][teamGenderGroup(team)].push(team);
    groups.total += 1;
  }

  for (const type of [groups.competition, groups.recreation]) {
    for (const gender of Object.keys(type) as GenderGroup[]) {
      type[gender].sort((left, right) => naturalCompare(left.name, right.name));
    }
  }
  return groups;
}

export interface AssociationTeamLink {
  teamId: string;
  teamName: string;
  officialName: string;
  side: "home" | "away";
  includedInStats: boolean;
}

export interface AssociationMatchView {
  match: Match;
  teamLinks: AssociationTeamLink[];
}

export function buildAssociationMatchViews(matches: Match[], teams: Team[]): AssociationMatchView[] {
  const teamById = new Map(teams.map((team) => [team.id, team]));
  return matches.flatMap((match) => {
    const teamLinks = (match.match_teams ?? []).flatMap((link) => {
      const team = teamById.get(link.team_id);
      if (!team) return [];
      return [{
        teamId: team.id,
        teamName: team.name,
        officialName: settingFor(team)?.nevobo_team_name ?? team.name,
        side: link.side,
        includedInStats: link.included_in_stats,
      } satisfies AssociationTeamLink];
    });
    return teamLinks.length ? [{ match, teamLinks }] : [];
  });
}

export interface AssociationMatchFilters {
  status: AssociationMatchStatus;
  search: string;
  teamId: string;
  side: AssociationMatchSide;
  location: string;
  today: string;
}

export function hasMatchScore(match: Match) {
  return match.home_score > 0 || match.away_score > 0;
}

export function filterAssociationMatches(views: AssociationMatchView[], filters: AssociationMatchFilters) {
  const query = normalized(filters.search).replace("–", "-");
  const locationFilter = filters.location === "all" ? "" : normalized(filters.location);

  return views.filter((view) => {
    const { match, teamLinks } = view;
    const scored = hasMatchScore(match);
    if (filters.status === "upcoming" && (scored || match.match_date < filters.today)) return false;
    if (filters.status === "played" && !scored) return false;

    const relevantLinks = filters.teamId === "all"
      ? teamLinks
      : teamLinks.filter((link) => link.teamId === filters.teamId);
    if (relevantLinks.length === 0) return false;
    if (filters.side !== "all" && !relevantLinks.some((link) => link.side === filters.side)) return false;
    if (locationFilter && normalized(match.location) !== locationFilter) return false;

    if (query) {
      const score = `${match.home_score}-${match.away_score}`;
      const searchable = [
        match.home_team,
        match.away_team,
        match.location,
        match.match_date,
        match.match_time,
        score,
        ...teamLinks.flatMap((link) => [link.teamName, link.officialName]),
      ].map(normalized).join(" ");
      if (!searchable.includes(query)) return false;
    }
    return true;
  });
}

export interface AssociationPlayerTeam {
  membershipId: string;
  teamId: string;
  teamName: string;
  shirtNumber: number;
}

export interface AssociationPlayerView {
  playerId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  gender: "M" | "V" | "X";
  primaryRoles: PlayerRole[];
  playableRoles: PlayerRole[];
  allRoles: PlayerRole[];
  teams: AssociationPlayerTeam[];
}

export function buildAssociationPlayers(memberships: PlayerMembership[]): AssociationPlayerView[] {
  const byPlayer = new Map<string, AssociationPlayerView>();
  for (const membership of memberships) {
    if (membership.status !== "active" || !membership.players || !membership.teams) continue;
    const player = membership.players;
    let view = byPlayer.get(player.id);
    if (!view) {
      const roles = [...(player.player_roles ?? [])].sort((left, right) => left.priority - right.priority || naturalCompare(left.role, right.role));
      const topPriority = roles[0]?.priority;
      const primaryRoles = roles.filter((role) => role.priority === topPriority).map((role) => role.role);
      const playableRoles = roles.filter((role) => role.priority !== topPriority).map((role) => role.role);
      view = {
        playerId: player.id,
        firstName: player.first_name,
        lastName: player.last_name ?? "",
        fullName: `${player.first_name} ${player.last_name ?? ""}`.trim(),
        gender: player.gender,
        primaryRoles,
        playableRoles,
        allRoles: [...primaryRoles, ...playableRoles],
        teams: [],
      };
      byPlayer.set(player.id, view);
    }
    view.teams.push({
      membershipId: membership.id,
      teamId: membership.team_id,
      teamName: membership.teams.name,
      shirtNumber: membership.shirt_number,
    });
  }

  return [...byPlayer.values()]
    .map((player) => ({
      ...player,
      teams: player.teams.sort((left, right) => naturalCompare(left.teamName, right.teamName)),
    }))
    .sort((left, right) => naturalCompare(left.fullName, right.fullName));
}

export interface AssociationPlayerFilters {
  search: string;
  teamId: string;
  role: "all" | PlayerRole;
  gender: "all" | "M" | "V" | "X";
}

export function filterAssociationPlayers(players: AssociationPlayerView[], filters: AssociationPlayerFilters) {
  const query = normalized(filters.search).replace(/^#/, "");
  return players.filter((player) => {
    if (filters.teamId !== "all" && !player.teams.some((team) => team.teamId === filters.teamId)) return false;
    if (filters.role !== "all" && !player.allRoles.includes(filters.role)) return false;
    if (filters.gender !== "all" && player.gender !== filters.gender) return false;
    if (!query) return true;
    const searchable = [
      player.fullName,
      ...player.allRoles.flatMap((role) => [role, ROLE_LABELS[role]]),
      ...player.teams.flatMap((team) => [team.teamName, String(team.shirtNumber)]),
    ].map(normalized).join(" ");
    return searchable.includes(query);
  });
}

export interface AssociationPosition {
  teamId: string;
  teamName: string;
  competitionId: string;
  competitionName: string;
  position: number;
  poolSize: number;
  points: number;
  played: number;
  setsFor: number;
  setsAgainst: number;
  champion: boolean;
}

interface TeamPerformance {
  teamId: string;
  teamName: string;
  percentage: number;
  points: number;
  maximum: number;
}

interface TeamForm {
  teamId: string;
  teamName: string;
  wins: number;
  draws: number;
  losses: number;
  sampleSize: number;
}

interface MatchFact {
  teamName: string;
  opponent: string;
  difference: number;
  match: Match;
}

export interface AssociationStats {
  teamCount: number;
  playedCount: number;
  upcomingCount: number;
  setsWon: number;
  setsLost: number;
  matchesWon: number;
  matchesDrawn: number;
  matchesLost: number;
  winPercentage: number;
  totalSets: number;
  bestTeam: TeamPerformance | null;
  bestForm: TeamForm | null;
  longestStreak: { teamName: string; count: number } | null;
  positions: AssociationPosition[];
  topPositions: AssociationPosition[];
  champions: AssociationPosition[];
  positionSummary: {
    total: number;
    first: number;
    topThree: number;
    topHalf: number;
    bottomHalf: number;
    average: number;
    median: number;
    averagePoolSize: number;
  } | null;
  positionDistribution: { position: number; count: number }[];
  busiestDay: { day: string; count: number } | null;
  busiestLocation: { name: string; count: number } | null;
  biggestWin: MatchFact | null;
  closestLongMatch: MatchFact | null;
}

function ownScores(match: Match, side: "home" | "away") {
  return side === "home"
    ? { own: match.home_score, opponent: match.away_score, opponentName: match.away_team }
    : { own: match.away_score, opponent: match.home_score, opponentName: match.home_team };
}

function matchSort(left: AssociationMatchView, right: AssociationMatchView) {
  return left.match.match_date.localeCompare(right.match.match_date)
    || (left.match.match_time ?? "").localeCompare(right.match.match_time ?? "");
}

export function buildAssociationStats(teams: Team[], matches: Match[], today: string): AssociationStats {
  const configuredTeams = teams.filter((team) => settingFor(team));
  const views = buildAssociationMatchViews(matches, configuredTeams);
  const includedEntries = views.flatMap((view) => view.teamLinks
    .filter((link) => link.includedInStats)
    .map((link) => ({ view, link })));
  const playedEntries = includedEntries.filter(({ view }) => hasMatchScore(view.match));
  const upcomingEntries = includedEntries.filter(({ view }) => !hasMatchScore(view.match) && view.match.match_date >= today);

  let setsWon = 0;
  let setsLost = 0;
  let matchesWon = 0;
  let matchesDrawn = 0;
  let matchesLost = 0;
  for (const { view, link } of playedEntries) {
    const score = ownScores(view.match, link.side);
    setsWon += score.own;
    setsLost += score.opponent;
    if (score.own > score.opponent) matchesWon += 1;
    else if (score.own < score.opponent) matchesLost += 1;
    else matchesDrawn += 1;
  }

  const positions: AssociationPosition[] = [];
  const performances: TeamPerformance[] = [];
  for (const team of configuredTeams) {
    const setting = settingFor(team);
    if (!setting?.competition_id || !setting.nevobo_team_name) continue;
    const competitionMatches = matches.filter((match) => match.competition_id === setting.competition_id);
    const standings = buildStandings(competitionMatches, setting.set_count);
    const knownNames = new Set(standings.map((row) => normalized(row.team)));
    const scheduledNames = new Set(competitionMatches.flatMap((match) => [match.home_team, match.away_team]));
    for (const scheduledName of scheduledNames) {
      if (knownNames.has(normalized(scheduledName))) continue;
      standings.push({
        team: scheduledName,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        points: 0,
        setsFor: 0,
        setsAgainst: 0,
        setDifference: 0,
        position: 0,
      });
    }
    standings.sort((left, right) => right.points - left.points || right.setDifference - left.setDifference || right.setsFor - left.setsFor);
    standings.forEach((row, index) => { row.position = index + 1; });
    const standing = standings.find((row) => normalized(row.team) === normalized(setting.nevobo_team_name));
    if (!standing) continue;

    const pointPosition = standings.filter((row) => row.points > standing.points).length + 1;
    const remainingByTeam = new Map<string, number>();
    for (const match of competitionMatches) {
      if (hasMatchScore(match) || match.match_date < today) continue;
      remainingByTeam.set(match.home_team, (remainingByTeam.get(match.home_team) ?? 0) + 1);
      remainingByTeam.set(match.away_team, (remainingByTeam.get(match.away_team) ?? 0) + 1);
    }
    const champion = pointPosition === 1 && standings.every((opponent) => {
      if (normalized(opponent.team) === normalized(standing.team)) return true;
      return opponent.points + (remainingByTeam.get(opponent.team) ?? 0) * 4 < standing.points;
    });

    positions.push({
      teamId: team.id,
      teamName: team.name,
      competitionId: setting.competition_id,
      competitionName: setting.competitions?.name ?? "Poule",
      position: pointPosition,
      poolSize: standings.length,
      points: standing.points,
      played: standing.played,
      setsFor: standing.setsFor,
      setsAgainst: standing.setsAgainst,
      champion,
    });
    const maximum = standing.played * 4;
    if (maximum > 0) {
      performances.push({
        teamId: team.id,
        teamName: team.name,
        percentage: standing.points / maximum,
        points: standing.points,
        maximum,
      });
    }
  }

  positions.sort((left, right) => left.position - right.position || naturalCompare(left.teamName, right.teamName));
  performances.sort((left, right) => right.percentage - left.percentage || naturalCompare(left.teamName, right.teamName));
  const topPosition = positions[0]?.position;
  const topPositions = topPosition == null ? [] : positions.filter((position) => position.position === topPosition);

  const teamEntries = new Map<string, { view: AssociationMatchView; link: AssociationTeamLink }[]>();
  for (const entry of playedEntries) {
    const current = teamEntries.get(entry.link.teamId) ?? [];
    current.push(entry);
    teamEntries.set(entry.link.teamId, current);
  }

  let longestStreak: AssociationStats["longestStreak"] = null;
  const forms: TeamForm[] = [];
  for (const [teamId, entries] of teamEntries) {
    const ordered = [...entries].sort((left, right) => matchSort(left.view, right.view));
    let currentStreak = 0;
    let bestStreak = 0;
    for (const { view, link } of ordered) {
      const score = ownScores(view.match, link.side);
      if (score.own > score.opponent) {
        currentStreak += 1;
        bestStreak = Math.max(bestStreak, currentStreak);
      } else {
        currentStreak = 0;
      }
    }
    const teamName = ordered[0]?.link.teamName ?? "";
    if (bestStreak > 0 && (!longestStreak || bestStreak > longestStreak.count)) {
      longestStreak = { teamName, count: bestStreak };
    }

    const recent = ordered.slice(-5);
    let wins = 0;
    let draws = 0;
    let losses = 0;
    for (const { view, link } of recent) {
      const score = ownScores(view.match, link.side);
      if (score.own > score.opponent) wins += 1;
      else if (score.own < score.opponent) losses += 1;
      else draws += 1;
    }
    if (recent.length) forms.push({ teamId, teamName, wins, draws, losses, sampleSize: recent.length });
  }
  forms.sort((left, right) => right.wins - left.wins || left.losses - right.losses || naturalCompare(left.teamName, right.teamName));

  const ownedMatches = views.map((view) => view.match);
  const dayCounts = new Map<number, number>();
  const locationCounts = new Map<string, { name: string; count: number }>();
  for (const match of ownedMatches) {
    const weekday = new Date(`${match.match_date}T12:00:00`).getDay();
    dayCounts.set(weekday, (dayCounts.get(weekday) ?? 0) + 1);
    if (match.location?.trim()) {
      const key = normalized(match.location);
      const location = locationCounts.get(key) ?? { name: match.location.trim(), count: 0 };
      location.count += 1;
      locationCounts.set(key, location);
    }
  }
  const busiestDayEntry = [...dayCounts.entries()].sort((left, right) => right[1] - left[1])[0];
  const busiestLocation = [...locationCounts.values()].sort((left, right) => right.count - left.count || naturalCompare(left.name, right.name))[0] ?? null;

  let biggestWin: MatchFact | null = null;
  let closestLongMatch: MatchFact | null = null;
  for (const { view, link } of playedEntries) {
    const { match } = view;
    const score = ownScores(match, link.side);
    const sets = [...(match.match_sets ?? [])].sort((left, right) => left.set_number - right.set_number);
    if (score.own > score.opponent && sets.length) {
      const difference = sets.reduce((sum, set) => sum + (link.side === "home"
        ? set.home_points - set.away_points
        : set.away_points - set.home_points), 0);
      if (!biggestWin || difference > biggestWin.difference) {
        biggestWin = { teamName: link.teamName, opponent: score.opponentName, difference, match };
      }
    }
    if (score.own + score.opponent >= 4 && sets.length) {
      const difference = sets.reduce((sum, set) => sum + Math.abs(set.home_points - set.away_points), 0);
      if (!closestLongMatch || difference < closestLongMatch.difference) {
        closestLongMatch = { teamName: link.teamName, opponent: score.opponentName, difference, match };
      }
    }
  }

  const positionSummary = (() => {
    if (!positions.length) return null;
    const orderedPositions = positions.map((position) => position.position).sort((left, right) => left - right);
    const middle = Math.floor(orderedPositions.length / 2);
    const median = orderedPositions.length % 2
      ? orderedPositions[middle]
      : (orderedPositions[middle - 1] + orderedPositions[middle]) / 2;
    const uniqueCompetitions = new Map<string, number>();
    for (const position of positions) uniqueCompetitions.set(position.competitionId, position.poolSize);
    const poolSizes = [...uniqueCompetitions.values()];
    return {
      total: positions.length,
      first: positions.filter((position) => position.position === 1).length,
      topThree: positions.filter((position) => position.position <= 3).length,
      topHalf: positions.filter((position) => position.position <= position.poolSize / 2).length,
      bottomHalf: positions.filter((position) => position.position > position.poolSize / 2).length,
      average: orderedPositions.reduce((sum, position) => sum + position, 0) / positions.length,
      median,
      averagePoolSize: poolSizes.reduce((sum, size) => sum + size, 0) / poolSizes.length,
    };
  })();

  const positionCounts = new Map<number, number>();
  for (const position of positions) positionCounts.set(position.position, (positionCounts.get(position.position) ?? 0) + 1);
  const decisiveMatches = matchesWon + matchesLost;

  return {
    teamCount: configuredTeams.length,
    playedCount: playedEntries.length,
    upcomingCount: upcomingEntries.length,
    setsWon,
    setsLost,
    matchesWon,
    matchesDrawn,
    matchesLost,
    winPercentage: decisiveMatches ? Math.round((matchesWon / decisiveMatches) * 100) : 0,
    totalSets: setsWon + setsLost,
    bestTeam: performances[0] ?? null,
    bestForm: forms[0] ?? null,
    longestStreak,
    positions,
    topPositions,
    champions: positions.filter((position) => position.champion),
    positionSummary,
    positionDistribution: [...positionCounts.entries()]
      .sort((left, right) => left[0] - right[0])
      .map(([position, count]) => ({ position, count })),
    busiestDay: busiestDayEntry ? { day: WEEKDAYS[busiestDayEntry[0]], count: busiestDayEntry[1] } : null,
    busiestLocation,
    biggestWin,
    closestLongMatch,
  };
}
