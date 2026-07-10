import type {
  MatchPresence,
  PlayerMembership,
  PlayerRole,
  PresenceStatus,
} from "@/domain/models";

export type ReadinessStatus = "ready" | "possible" | "problem";
export type ReadinessPlayingSystem = "2S" | "SD";

export interface RoleShortage {
  role: PlayerRole;
  available: number;
  required: number;
}

export interface ReadinessSnapshot {
  playerCount: number;
  femaleCount: number;
  roleShortages: RoleShortage[];
  issues: string[];
  ok: boolean;
}

export interface MatchReadiness {
  status: ReadinessStatus;
  current: ReadinessSnapshot;
  possible: ReadinessSnapshot;
  openCount: number;
  isMixed: boolean;
  minFemale: number;
}

export interface ReadinessConfig {
  playingSystem: ReadinessPlayingSystem;
  hasLibero: boolean;
  minFemale: number;
  teamNames: ReadonlyArray<string | null | undefined>;
}

interface ReadinessPlayer {
  id: string;
  gender: "M" | "V" | "X";
  roles: ReadonlyArray<{ role: PlayerRole }>;
}

export const readinessRoleLabels: Record<PlayerRole, string> = {
  S: "spelverdeler",
  M: "midden",
  B: "buiten",
  D: "diagonaal",
  L: "libero",
};

export function getReadinessPositions(
  playingSystem: ReadinessPlayingSystem,
  hasLibero: boolean,
): PlayerRole[] {
  const roles: PlayerRole[] = playingSystem === "SD"
    ? ["S", "M", "B", "B", "M", "D"]
    : ["S", "M", "B", "B", "M", "S"];
  return hasLibero ? [...roles, "L"] : roles;
}

export function isMixedTeamName(...names: Array<string | null | undefined>): boolean {
  const source = names.filter(Boolean).join(" ").toUpperCase();
  return /\bX[RS]?\s*\d/.test(source) || /\bGEMENGD\b/.test(source);
}

export function isMembershipEligible(membership: PlayerMembership, matchDate: string): boolean {
  return matchDate >= membership.joined_on && (!membership.left_on || matchDate <= membership.left_on);
}

function roleRequirements(config: Pick<ReadinessConfig, "playingSystem" | "hasLibero">): Map<PlayerRole, number> {
  const requirements = new Map<PlayerRole, number>();
  for (const role of getReadinessPositions(config.playingSystem, config.hasLibero)) {
    requirements.set(role, (requirements.get(role) ?? 0) + 1);
  }
  return requirements;
}

function evaluate(players: ReadinessPlayer[], config: ReadinessConfig, mixed: boolean): ReadinessSnapshot {
  const issues: string[] = [];
  const requiredCount = getReadinessPositions(config.playingSystem, config.hasLibero).length;
  if (players.length < requiredCount) {
    issues.push(`${players.length} spelers beschikbaar (minimaal ${requiredCount})`);
  }

  const femaleCount = players.filter((player) => player.gender === "V").length;
  if (mixed && config.minFemale > 0 && femaleCount < config.minFemale) {
    issues.push(`${femaleCount} vrouwen beschikbaar (minimaal ${config.minFemale})`);
  }

  const roleShortages = [...roleRequirements(config)]
    .map(([role, required]) => ({
      role,
      required,
      available: players.filter((player) => player.roles.some((option) => option.role === role)).length,
    }))
    .filter(({ available, required }) => available < required);

  for (const shortage of roleShortages) {
    issues.push(`${readinessRoleLabels[shortage.role]}: ${shortage.available}/${shortage.required} beschikbaar`);
  }

  return {
    playerCount: players.length,
    femaleCount,
    roleShortages,
    issues,
    ok: issues.length === 0,
  };
}

export function computeReadinessForPlayers(
  players: ReadinessPlayer[],
  statusForPlayer: (playerId: string) => PresenceStatus | undefined,
  config: ReadinessConfig,
): MatchReadiness {
  const currentPlayers = players.filter((player) => statusForPlayer(player.id) === "present");
  const possiblePlayers = players.filter((player) => statusForPlayer(player.id) !== "absent");
  const openCount = players.filter((player) => {
    const status = statusForPlayer(player.id) ?? "unknown";
    return status === "unknown" || status === "uncertain";
  }).length;
  const mixed = isMixedTeamName(...config.teamNames);
  const current = evaluate(currentPlayers, config, mixed);
  const possible = evaluate(possiblePlayers, config, mixed);

  return {
    status: current.ok ? "ready" : possible.ok ? "possible" : "problem",
    current,
    possible,
    openCount,
    isMixed: mixed,
    minFemale: config.minFemale,
  };
}

export function computeMatchReadiness(
  memberships: PlayerMembership[],
  presence: MatchPresence[],
  config: ReadinessConfig,
  matchDate: string,
): MatchReadiness {
  const eligiblePlayers = memberships
    .filter((membership) => membership.status === "active" && isMembershipEligible(membership, matchDate))
    .flatMap((membership): ReadinessPlayer[] => {
      const player = membership.players;
      if (!player) return [];
      return [{
        id: membership.player_id,
        gender: player.gender,
        // Every configured role counts, including multiple roles with equal priority.
        roles: player.player_roles ?? [],
      }];
    });
  const statuses = new Map(presence.map((row) => [row.player_id, row.status]));
  return computeReadinessForPlayers(eligiblePlayers, (playerId) => statuses.get(playerId), config);
}

export function readinessLabel(status: ReadinessStatus): string {
  if (status === "ready") return "Klaar";
  if (status === "possible") return "Mogelijk";
  return "Probleem";
}
