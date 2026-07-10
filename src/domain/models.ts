export type SeasonStatus = "planning" | "active" | "archived";
export type Placement = "statistics" | "lab" | "hidden";
export type PresenceStatus = "present" | "uncertain" | "absent" | "unknown";
export type PlayerRole = "S" | "M" | "B" | "D" | "L";

export interface Season {
  id: string;
  name: string;
  status: SeasonStatus;
  start_date: string | null;
  end_date: string | null;
  archived_at: string | null;
}

export interface Team {
  id: string;
  name: string;
  team_season_settings?: TeamSeasonSettings[];
}

export interface TeamSeasonSettings {
  id: string;
  team_id: string;
  season_id: string;
  competition_id: string | null;
  nevobo_team_name: string | null;
  set_count: number;
  min_female: number;
  playing_system: "2S" | "SD";
  has_libero: boolean;
  sync_enabled: boolean;
  competitions?: Competition | null;
}

export interface Competition {
  id: string;
  season_id: string;
  name: string;
  source_url: string | null;
  set_count: number;
}

export interface Player {
  id: string;
  first_name: string;
  last_name: string | null;
  gender: "M" | "V" | "X";
  player_roles?: PlayerRoleRecord[];
  player_season_memberships?: PlayerMembership[];
}

export interface PlayerRoleRecord {
  id: number;
  player_id: string;
  role: PlayerRole;
  priority: number;
}

export interface PlayerMembership {
  id: string;
  player_id: string;
  team_id: string;
  season_id: string;
  shirt_number: number;
  status: "active" | "inactive";
  joined_on: string;
  left_on: string | null;
  players?: Player;
  teams?: Team;
}

export interface MatchSet {
  id: number;
  match_id: string;
  set_number: number;
  home_points: number;
  away_points: number;
}

export interface MatchTeam {
  id: number;
  match_id: string;
  team_id: string;
  side: "home" | "away";
  included_in_stats: boolean;
  teams?: Team;
}

export interface Match {
  id: string;
  season_id: string;
  competition_id: string | null;
  nevobo_match_id: string | null;
  match_date: string;
  match_time: string | null;
  location: string | null;
  home_team: string;
  away_team: string;
  home_score: number;
  away_score: number;
  match_sets?: MatchSet[];
  match_teams?: MatchTeam[];
}

export interface MatchPresence {
  id: string;
  match_id: string;
  team_id: string;
  player_id: string;
  status: PresenceStatus;
}

export interface StandingRow {
  team: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  points: number;
  setsFor: number;
  setsAgainst: number;
  setDifference: number;
  position: number;
}
