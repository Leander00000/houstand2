import type {
  Competition,
  Placement,
  PlayerMembership,
  PlayerRole,
  Season,
  Team,
  TeamSeasonSettings,
} from "@/domain/models";

export interface ManagedMembership extends PlayerMembership {
  players: NonNullable<PlayerMembership["players"]>;
}

export interface ManagedTeam extends Team {
  team_season_settings?: TeamSeasonSettings[];
  player_season_memberships?: Array<Pick<PlayerMembership, "id" | "season_id" | "status">>;
}

export interface GraphSetting {
  id?: string;
  team_id: string;
  graph_key: string;
  graph_label: string;
  placement: Placement;
  sort_order: number;
}

export interface SyncRun {
  id: string;
  season_id: string | null;
  team_id: string | null;
  competition_id: string | null;
  status: "running" | "success" | "partial" | "failed" | "skipped";
  mode: "scheduled" | "all" | "team" | "discover";
  match_count: number;
  message: string | null;
  details: unknown;
  started_at: string;
  finished_at: string | null;
}

export interface ErrorLogRow {
  id: string;
  created_at: string;
  team_id: string | null;
  route: string | null;
  source: string;
  level: "info" | "warn" | "error";
  message: string;
  stack: string | null;
  context: unknown;
}

export interface TeamManagementData {
  team: Team;
  settings: TeamSeasonSettings | null;
  competitions: Competition[];
}

export interface RoleChoice {
  role: PlayerRole;
  priority: 1 | 2 | 3;
}

export interface NewPlayerDraft {
  firstName: string;
  lastName: string;
  gender: "M" | "V" | "X";
  shirtNumber: string;
  joinedOn: string;
  roles: RoleChoice[];
}

export interface SeasonRolloverDraft {
  name: string;
  startDate: string;
  endDate: string;
}

export type AdminSection = "teams" | "seasons" | "monitoring" | "pin";
export type TeamSection = "players" | "settings" | "graphs";

export interface AdminOverviewData {
  teams: ManagedTeam[];
  seasons: Season[];
}
