import type {
  Match,
  MatchPresence,
  PlayerMembership,
  PlayerRole,
} from "@/domain/models";
import type { LineupRow } from "@/data/queries";

export type AnalyticsPlacement = "statistics" | "lab" | "hidden";

export interface AnalyticsPlayer {
  id: string;
  name: string;
  shirtNumber: number;
  gender: "M" | "V" | "X";
  primaryRoles: PlayerRole[];
  backupRoles: PlayerRole[];
}

export interface AnalyticsContext {
  teamId: string;
  teamName: string;
  setCount: number;
  minFemale: number;
  teamMatches: Match[];
  poolMatches: Match[];
  players: AnalyticsPlayer[];
  lineups: LineupRow[];
  presence: MatchPresence[];
}

export interface GraphVisibilityRow {
  graph_key: string;
  graph_label: string;
  placement: AnalyticsPlacement;
  sort_order: number;
}

export function playersFromMemberships(memberships: PlayerMembership[]): AnalyticsPlayer[] {
  return memberships.map((membership) => {
    const roles = [...(membership.players?.player_roles ?? [])].sort(
      (left, right) => left.priority - right.priority,
    );
    return {
      id: membership.player_id,
      name: [membership.players?.first_name, membership.players?.last_name]
        .filter(Boolean)
        .join(" "),
      shirtNumber: membership.shirt_number,
      gender: membership.players?.gender ?? "X",
      primaryRoles: roles.filter((role) => role.priority === 1).map((role) => role.role),
      backupRoles: roles.filter((role) => role.priority > 1).map((role) => role.role),
    };
  });
}
