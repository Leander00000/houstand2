import { describe, expect, it } from "vitest";
import type { Match, PlayerRole } from "@/domain/models";
import {
  buildEditableLineups,
  computeMatchReadiness,
  computeOpponentPreview,
  generateAutomaticLineups,
  getPositionRoles,
  validateLineupSet,
} from "@/features/match-detail/logic";
import type { EditableLineupSet, MatchPlayer } from "@/features/match-detail/types";

function player(id: string, name: string, gender: MatchPlayer["gender"], roles: PlayerRole[]): MatchPlayer {
  return {
    id,
    name,
    gender,
    shirtNumber: Number(id.replace(/\D/g, "")) || 0,
    roles: roles.map((role) => ({ role, priority: 1 })),
  };
}

const basePlayers = [
  player("p1", "Ada", "V", ["S"]),
  player("p2", "Bas", "M", ["S"]),
  player("p3", "Cato", "V", ["M"]),
  player("p4", "Daan", "M", ["M"]),
  player("p5", "Evi", "V", ["B"]),
  player("p6", "Finn", "M", ["B"]),
  player("p7", "Gwen", "V", ["D"]),
  player("p8", "Hugo", "M", ["L"]),
];

function match(overrides: Partial<Match>): Match {
  return {
    id: "match",
    season_id: "season",
    competition_id: "competition",
    nevobo_match_id: null,
    match_date: "2026-01-01",
    match_time: null,
    location: null,
    home_team: "A",
    away_team: "B",
    home_score: 0,
    away_score: 0,
    match_sets: [],
    match_teams: [],
    ...overrides,
  };
}

describe("match-detail lineup logic", () => {
  it("uses the correct roles for both playing systems and a libero", () => {
    expect(getPositionRoles("2S", false)).toEqual(["S", "M", "B", "B", "M", "S"]);
    expect(getPositionRoles("SD", true)).toEqual(["S", "M", "B", "B", "M", "D", "L"]);
  });

  it("generates valid 2-setter lineups with the configured female minimum", () => {
    const result = generateAutomaticLineups(basePlayers, [
      { setNumber: 1, playingSystem: "2S", hasLibero: false },
      { setNumber: 2, playingSystem: "2S", hasLibero: false },
    ], 3);

    expect(result.error).toBeUndefined();
    expect(result.sets).toHaveLength(2);
    for (const set of result.sets) {
      expect(new Set(set.positions.map((position) => position.playerId)).size).toBe(6);
      const women = set.positions.filter((position) => basePlayers.find((candidate) => candidate.id === position.playerId)?.gender === "V");
      expect(women.length).toBeGreaterThanOrEqual(3);
    }
  });

  it("supports setter-diagonal and libero overrides per set", () => {
    const result = generateAutomaticLineups(basePlayers, [
      { setNumber: 1, playingSystem: "SD", hasLibero: true },
    ], 3);

    expect(result.error).toBeUndefined();
    expect(result.sets[0]?.positions.map((position) => position.role)).toEqual(["S", "M", "B", "B", "M", "D", "L"]);
    expect(new Set(result.sets[0]?.positions.map((position) => position.playerId)).size).toBe(7);
  });

  it("reports the missing role when automatic generation is impossible", () => {
    const result = generateAutomaticLineups(basePlayers.filter((candidate) => !candidate.roles.some((role) => role.role === "D")), [
      { setNumber: 1, playingSystem: "SD", hasLibero: false },
    ], 0);
    expect(result.error).toContain("diagonaal");
  });

  it("keeps multiple equally primary positions valid", () => {
    const flexible = player("p9", "Iris", "V", ["S", "B"]);
    const set: EditableLineupSet = {
      setNumber: 1,
      playingSystem: "2S",
      hasLibero: false,
      positions: [
        { positionIndex: 0, role: "S", playerId: "p9" },
        { positionIndex: 1, role: "M", playerId: "p3" },
        { positionIndex: 2, role: "B", playerId: "p5" },
        { positionIndex: 3, role: "B", playerId: "p6" },
        { positionIndex: 4, role: "M", playerId: "p4" },
        { positionIndex: 5, role: "S", playerId: "p2" },
      ],
    };
    const validation = validateLineupSet(set, [...basePlayers, flexible], 3);
    expect(validation.valid).toBe(true);
    expect(validation.warnings).toEqual([]);
  });

  it("restores set-specific configuration and assignments", () => {
    const sets = buildEditableLineups(1, "2S", false, [{
      id: "lineup",
      match_id: "match",
      team_id: "team",
      set_number: 1,
      position_index: 5,
      player_id: "p7",
      role: "D",
    }], []);
    expect(sets[0]?.playingSystem).toBe("SD");
    expect(sets[0]?.positions[5]).toMatchObject({ role: "D", playerId: "p7" });
  });
});

describe("match readiness", () => {
  it("distinguishes ready now from possible with open reactions", () => {
    const presence = Object.fromEntries(basePlayers.slice(0, 6).map((candidate, index) => [candidate.id, index < 5 ? "present" : "unknown"])) as Record<string, "present" | "unknown">;
    const readiness = computeMatchReadiness(basePlayers.slice(0, 6), presence, {
      playingSystem: "2S",
      hasLibero: false,
      minFemale: 3,
      teamNames: ["Hou Stand XR 3"],
    });
    expect(readiness.status).toBe("possible");
    expect(readiness.current.ok).toBe(false);
    expect(readiness.possible.ok).toBe(true);
  });
});

describe("opponent preview", () => {
  it("uses only results before the selected match", () => {
    const current = match({ id: "current", match_date: "2026-02-01", home_team: "Hou Stand", away_team: "Opponent" });
    const prior = match({
      id: "prior",
      match_date: "2026-01-10",
      home_team: "Opponent",
      away_team: "Other",
      home_score: 3,
      away_score: 1,
      match_sets: [{ id: 1, match_id: "prior", set_number: 1, home_points: 25, away_points: 19 }],
    });
    const future = match({ id: "future", match_date: "2026-03-01", home_team: "Opponent", away_team: "Other", home_score: 0, away_score: 4 });
    const h2h = match({ id: "h2h", match_date: "2026-01-20", home_team: "Hou Stand", away_team: "Opponent", home_score: 2, away_score: 2 });
    const preview = computeOpponentPreview([prior, current, future, h2h], current, "Hou Stand", "Opponent");

    expect(preview.played).toBe(2);
    expect(preview.wins).toBe(1);
    expect(preview.draws).toBe(1);
    expect(preview.losses).toBe(0);
    expect(preview.headToHead.map((candidate) => candidate.id)).toEqual(["h2h"]);
    expect(preview.pointsFor).toBe(25);
  });
});
