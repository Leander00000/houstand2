import type { Match, MatchPresence, PlayerMembership, PlayerRole } from "@/domain/models";
import type { LineupRow } from "@/data/queries";
import { buildTeamSeasonSummary, pointBalance, setFlow } from "@/features/team-insights/matchMetrics";
import { commonOpponentComparisons } from "@/features/team-insights/opponents";
import { buildPlayerSeasonMetrics } from "@/features/team-insights/playerMetrics";
import { computePlayerImpacts, predictMatch } from "@/features/team-insights/predictor";
import { computeMatchReadiness } from "@/features/team-insights/readiness";
import { buildDetailedStandings } from "@/features/team-insights/standings";

function match(input: Partial<Match> & Pick<Match, "id" | "match_date" | "home_team" | "away_team" | "home_score" | "away_score">): Match {
  return {
    season_id: "season",
    competition_id: "competition",
    nevobo_match_id: null,
    match_time: "20:00:00",
    location: null,
    match_sets: [],
    match_teams: [{ id: 1, match_id: input.id, team_id: "team", side: input.home_team === "Team X" ? "home" : "away", included_in_stats: true }],
    ...input,
  };
}

function membership(id: string, roles: PlayerRole[], joinedOn = "2026-01-01"): PlayerMembership {
  return {
    id: `membership-${id}`,
    player_id: id,
    team_id: "team",
    season_id: "season",
    shirt_number: Number(id.replace(/\D/g, "")) || 1,
    status: "active",
    joined_on: joinedOn,
    left_on: null,
    players: {
      id,
      first_name: id,
      last_name: null,
      gender: "M",
      player_roles: roles.map((role, index) => ({ id: index, player_id: id, role, priority: 1 })),
    },
  };
}

describe("team insight calculations", () => {
  it("uses normalized set data for point balance, set flow and season highlights", () => {
    const matches = [
      match({ id: "m1", match_date: "2026-01-01", home_team: "Team X", away_team: "A", home_score: 3, away_score: 1, match_sets: [
        { id: 1, match_id: "m1", set_number: 1, home_points: 25, away_points: 20 },
        { id: 2, match_id: "m1", set_number: 2, home_points: 21, away_points: 25 },
      ] }),
      match({ id: "m2", match_date: "2026-01-02", home_team: "B", away_team: "Team X", home_score: 0, away_score: 4, match_sets: [
        { id: 3, match_id: "m2", set_number: 1, home_points: 10, away_points: 25 },
      ] }),
      match({ id: "m3", match_date: "2026-01-03", home_team: "Team X", away_team: "C", home_score: 1, away_score: 3, match_sets: [
        { id: 4, match_id: "m3", set_number: 1, home_points: 18, away_points: 25 },
      ] }),
    ];
    expect(pointBalance(matches[0], "Team X")).toMatchObject({ pointsFor: 46, pointsAgainst: 45, difference: 1 });
    expect(setFlow(matches[0], "Team X")).toEqual(["W", "V"]);
    const summary = buildTeamSeasonSummary(matches, "Team X", "team");
    expect(summary).toMatchObject({ played: 3, wins: 2, losses: 1, form: ["W", "W", "V"] });
    expect(summary.bestMatch?.opponent).toBe("B");
    expect(summary.worstMatch?.opponent).toBe("C");
  });

  it("counts only matches inside a player's membership dates", () => {
    const player = membership("p1", ["S"], "2026-02-01");
    const matches = [
      match({ id: "before", match_date: "2026-01-10", home_team: "Team X", away_team: "A", home_score: 3, away_score: 1 }),
      match({ id: "after", match_date: "2026-02-10", home_team: "Team X", away_team: "A", home_score: 3, away_score: 1 }),
    ];
    const presence: MatchPresence[] = [{ id: "presence", match_id: "after", team_id: "team", player_id: "p1", status: "present" }];
    const metrics = buildPlayerSeasonMetrics(player, matches, presence, []);
    expect(metrics.eligibleMatches).toBe(1);
    expect(metrics.attendancePercentage).toBe(100);
  });

  it("accepts equal-priority multi-position players in readiness checks", () => {
    const memberships = [
      membership("p1", ["S", "D"]), membership("p2", ["S", "B"]), membership("p3", ["M"]),
      membership("p4", ["M", "B"]), membership("p5", ["B", "D"]), membership("p6", ["B"]),
    ];
    const presence = memberships.map((row, index): MatchPresence => ({ id: `r${index}`, match_id: "m", team_id: "team", player_id: row.player_id, status: "present" }));
    const config = { playingSystem: "2S", minFemale: 0, hasLibero: false, teamNames: ["Team X"] } as const;
    expect(computeMatchReadiness(memberships, presence, config, "2026-02-01").status).toBe("ready");
    presence[1] = { ...presence[1], status: "absent" };
    expect(computeMatchReadiness(memberships, presence, config, "2026-02-01").status).toBe("problem");
  });

  it("uses the selected system and only enforces the female minimum for mixed teams", () => {
    const memberships = [
      membership("p1", ["S"]), membership("p2", ["D"]), membership("p3", ["M"]),
      membership("p4", ["M"]), membership("p5", ["B"]), membership("p6", ["B"]),
    ];
    const presence = memberships.map((row, index): MatchPresence => ({ id: `r${index}`, match_id: "m", team_id: "team", player_id: row.player_id, status: "present" }));

    expect(computeMatchReadiness(memberships, presence, {
      playingSystem: "SD",
      hasLibero: false,
      minFemale: 3,
      teamNames: ["Hou Stand Heren 3"],
    }, "2026-02-01").status).toBe("ready");
    expect(computeMatchReadiness(memberships, presence, {
      playingSystem: "2S",
      hasLibero: false,
      minFemale: 0,
      teamNames: ["Hou Stand Heren 3"],
    }, "2026-02-01").status).toBe("problem");
    expect(computeMatchReadiness(memberships, presence, {
      playingSystem: "SD",
      hasLibero: false,
      minFemale: 3,
      teamNames: ["Hou Stand XR 3"],
    }, "2026-02-01").status).toBe("problem");
  });

  it("builds official standings and common-opponent comparisons", () => {
    const matches = [
      match({ id: "ours", match_date: "2026-01-01", home_team: "Team X", away_team: "Common", home_score: 4, away_score: 0 }),
      match({ id: "theirs", match_date: "2026-01-02", home_team: "Opponent", away_team: "Common", home_score: 2, away_score: 2 }),
      match({ id: "direct", match_date: "2026-01-03", home_team: "Team X", away_team: "Opponent", home_score: 3, away_score: 1 }),
    ];
    const standings = buildDetailedStandings(matches, 4);
    expect(standings[0]).toMatchObject({ team: "Team X", position: 1, points: 7 });
    const comparison = commonOpponentComparisons(matches, "Opponent", "Team X", standings);
    expect(comparison).toHaveLength(1);
    expect(comparison[0]).toMatchObject({ opponent: "Common", opponentScore: "2–2", ourScore: "4–0", setDifference: 4 });
    expect(standings.every((row) => row.performance >= 0 && row.performance <= 100)).toBe(true);
  });

  it("predicts for the supplied team name instead of a hard-coded team", () => {
    const memberships = [membership("p1", ["S"]), membership("p2", ["M"]), membership("p3", ["B"]), membership("p4", ["D"]), membership("p5", ["B"]), membership("p6", ["M"])];
    const matches = [
      match({ id: "one", match_date: "2026-01-01", home_team: "Team X", away_team: "Opponent", home_score: 4, away_score: 0 }),
      match({ id: "two", match_date: "2026-01-02", home_team: "Opponent", away_team: "Other", home_score: 0, away_score: 4 }),
    ];
    const lineups: LineupRow[] = [];
    const impacts = computePlayerImpacts(memberships, matches, lineups, "Team X", "team");
    const prediction = predictMatch({ opponent: "Opponent", selectedPlayerIds: new Set(memberships.map((row) => row.player_id)), memberships, matches, impacts, teamName: "Team X", teamId: "team", setCount: 4 });
    expect(prediction.winProbability).toBeGreaterThan(50);
    expect(prediction.expectedScore).toMatch(/^([0-4])–([0-4])$/);
    expect(prediction.factors).toHaveLength(4);
  });
});
