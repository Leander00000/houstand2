import type { Placement, PlayerRole } from "@/domain/models";

export const ROLE_OPTIONS: Array<{ value: PlayerRole; label: string }> = [
  { value: "S", label: "Spelverdeler" },
  { value: "M", label: "Midden" },
  { value: "B", label: "Buiten" },
  { value: "D", label: "Diagonaal" },
  { value: "L", label: "Libero" },
];

export const ROLE_PRIORITY_OPTIONS = [
  { value: "0", label: "Niet" },
  { value: "1", label: "Hoofdrol" },
  { value: "2", label: "Reserve 1" },
  { value: "3", label: "Reserve 2" },
] as const;

export const GRAPH_REGISTRY: Array<{
  key: string;
  label: string;
  defaultPlacement: Placement;
  sortOrder: number;
}> = [
  { key: "match_results", label: "Wedstrijdresultaten (W/G/V)", defaultPlacement: "statistics", sortOrder: 10 },
  { key: "scenario", label: "Eindstand-scenario", defaultPlacement: "statistics", sortOrder: 20 },
  { key: "set_winloss", label: "Winst/verlies per set", defaultPlacement: "statistics", sortOrder: 30 },
  { key: "close_blowout", label: "Close- en blowoutsets", defaultPlacement: "statistics", sortOrder: 40 },
  { key: "set_diff", label: "Setverschil en moving average", defaultPlacement: "statistics", sortOrder: 50 },
  { key: "avg_opponent_pos", label: "Gemiddelde positie tegenstanders", defaultPlacement: "statistics", sortOrder: 60 },
  { key: "avg_points_set", label: "Gemiddelde punten per set", defaultPlacement: "statistics", sortOrder: 70 },
  { key: "performance_index", label: "Prestatie-index", defaultPlacement: "statistics", sortOrder: 80 },
  { key: "primary_position_coverage", label: "Primaire-positiedekking", defaultPlacement: "lab", sortOrder: 110 },
  { key: "position_winrate_role", label: "Setwinst per positie en roltype", defaultPlacement: "lab", sortOrder: 120 },
  { key: "playtime_utilization", label: "Speeltijdverdeling", defaultPlacement: "lab", sortOrder: 130 },
  { key: "momentum", label: "Momentumcurve", defaultPlacement: "lab", sortOrder: 140 },
  { key: "consecutive_sets", label: "Twee sets achter elkaar versus rust", defaultPlacement: "lab", sortOrder: 150 },
  { key: "time_performance", label: "Prestatie per tijdstip", defaultPlacement: "lab", sortOrder: 160 },
  { key: "home_away", label: "Thuis- versus uitprestatie", defaultPlacement: "lab", sortOrder: 170 },
  { key: "chemistry", label: "Spelerchemiematrix", defaultPlacement: "lab", sortOrder: 180 },
  { key: "lineup_analysis", label: "Opstellingsanalyse", defaultPlacement: "lab", sortOrder: 190 },
  { key: "player_impact", label: "Speler-impactcorrelatie", defaultPlacement: "hidden", sortOrder: 200 },
  { key: "voorspeller", label: "Wedstrijdvoorspeller", defaultPlacement: "lab", sortOrder: 210 },
];

export const PLACEMENT_OPTIONS: Array<{ value: Placement; label: string }> = [
  { value: "statistics", label: "Statistieken" },
  { value: "lab", label: "Lab" },
  { value: "hidden", label: "Verborgen" },
];

export const SET_COUNT_OPTIONS = [1, 2, 3, 4, 5] as const;

export const PLAYING_SYSTEM_OPTIONS = [
  { value: "2S", label: "2 spelverdelers (S-M-B-B-M-S)" },
  { value: "SD", label: "Spelverdeler + diagonaal (S-M-B-D-M-B)" },
] as const;
