import type { Match, PlayerRole, PresenceStatus } from "@/domain/models";

export type PlayingSystem = "2S" | "SD";

export interface MatchPlayerRole {
  role: PlayerRole;
  priority: number;
}

export interface MatchPlayer {
  id: string;
  name: string;
  shirtNumber: number;
  gender: "M" | "V" | "X";
  roles: MatchPlayerRole[];
}

export interface EditableLineupPosition {
  positionIndex: number;
  role: PlayerRole;
  playerId: string | null;
}

export interface EditableLineupSet {
  setNumber: number;
  playingSystem: PlayingSystem;
  hasLibero: boolean;
  positions: EditableLineupPosition[];
}

export interface StoredLineupRow {
  id: string;
  match_id: string;
  team_id: string;
  set_number: number;
  position_index: number;
  player_id: string;
  role: PlayerRole;
}

export interface StoredSetConfig {
  id: string;
  match_id: string;
  team_id: string;
  set_number: number;
  playing_system: PlayingSystem;
  has_libero: boolean;
}

export interface TeamMatchNote {
  id: string;
  match_id: string;
  team_id: string;
  notes: string;
}

export type PresenceByPlayer = Record<string, PresenceStatus>;

export interface MatchDetailRecord extends Match {
  match_teams: NonNullable<Match["match_teams"]>;
}

export interface LineupValidation {
  valid: boolean;
  complete: boolean;
  errors: string[];
  warnings: string[];
}

export interface OpponentPreviewData {
  played: number;
  wins: number;
  losses: number;
  draws: number;
  setsFor: number;
  setsAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
  position: number | null;
  teamCount: number;
  recent: Match[];
  headToHead: Match[];
  perSet: Array<{ setNumber: number; won: number; lost: number }>;
  summary: string[];
}
