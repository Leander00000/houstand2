import type { AnalyticsPlacement } from "@/features/analytics/types";

export type AnalyticsGraphGroup = "statistics" | "lab";

export interface AnalyticsGraphDefinition {
  key: string;
  label: string;
  group: AnalyticsGraphGroup;
  sortOrder: number;
  defaultPlacement?: AnalyticsPlacement;
}

export const ANALYTICS_GRAPHS = [
  { key: "match_results", label: "Wedstrijdresultaten (W/G/L)", group: "statistics", sortOrder: 10 },
  { key: "scenario", label: "Eindstand-scenario", group: "statistics", sortOrder: 20 },
  { key: "set_winloss", label: "W/L per set", group: "statistics", sortOrder: 30 },
  { key: "close_blowout", label: "Close & Blowout sets", group: "statistics", sortOrder: 40 },
  { key: "set_diff", label: "Setverschil en Moving Average", group: "statistics", sortOrder: 50 },
  { key: "avg_opponent_pos", label: "Gemiddelde positie tegenstanders", group: "statistics", sortOrder: 60 },
  { key: "avg_points_set", label: "Gemiddelde punten per set (PV/PT)", group: "statistics", sortOrder: 70 },
  { key: "performance_index", label: "Prestatie Index", group: "statistics", sortOrder: 80 },
  { key: "primary_position_coverage", label: "Primaire-positie dekking", group: "lab", sortOrder: 110 },
  { key: "position_winrate_role", label: "Setwinst per positie & rol-type", group: "lab", sortOrder: 120 },
  { key: "playtime_utilization", label: "Speeltijd-verdeling", group: "lab", sortOrder: 130 },
  { key: "momentum", label: "Momentum Curve", group: "lab", sortOrder: 140 },
  { key: "consecutive_sets", label: "Twee sets achter elkaar vs setje rust", group: "lab", sortOrder: 150 },
  { key: "time_performance", label: "Prestatie per Tijdstip", group: "lab", sortOrder: 160 },
  { key: "home_away", label: "Thuis vs Uit Prestatie", group: "lab", sortOrder: 170 },
  { key: "chemistry", label: "Speler Chemie Matrix", group: "lab", sortOrder: 180 },
  { key: "lineup_analysis", label: "Opstelling-analyse", group: "lab", sortOrder: 190 },
  { key: "player_impact", label: "Speler-impact correlatie", group: "lab", sortOrder: 200, defaultPlacement: "hidden" },
  { key: "voorspeller", label: "Wedstrijdvoorspeller", group: "lab", sortOrder: 210 },
] as const satisfies readonly AnalyticsGraphDefinition[];

export type AnalyticsGraphKey = (typeof ANALYTICS_GRAPHS)[number]["key"];

export function graphsForPlacement(
  placement: AnalyticsGraphGroup,
  overrides: ReadonlyMap<string, { placement: AnalyticsPlacement; sortOrder: number }>,
): Array<(typeof ANALYTICS_GRAPHS)[number]> {
  return ANALYTICS_GRAPHS
    .filter((graph) => {
      const override = overrides.get(graph.key);
      const graphDefault = "defaultPlacement" in graph ? graph.defaultPlacement : graph.group;
      return (override?.placement ?? graphDefault) === placement;
    })
    .sort((left, right) => {
      const leftOrder = overrides.get(left.key)?.sortOrder || left.sortOrder;
      const rightOrder = overrides.get(right.key)?.sortOrder || right.sortOrder;
      return leftOrder - rightOrder;
    });
}
