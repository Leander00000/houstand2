import { describe, expect, it } from "vitest";
import type { Match, Player, PlayerMembership, Team } from "@/domain/models";
import {
  buildAssociationMatchViews,
  buildAssociationPlayers,
  buildAssociationStats,
  filterAssociationMatches,
  filterAssociationPlayers,
  groupAssociationTeams,
} from "@/features/association/association-data";

function team(id: string, name: string, officialName: string, setCount = 5): Team {
  return {
    id,
    name,
    team_season_settings: [{
      id: `setting-${id}`,
      team_id: id,
      season_id: "season",
      competition_id: "competition",
      nevobo_team_name: officialName,
      set_count: setCount,
      min_female: 0,
      playing_system: "2S",
      has_libero: false,
      sync_enabled: true,
      competitions: {
        id: "competition",
        season_id: "season",
        name: "Derde divisie A",
        source_url: null,
        set_count: setCount,
      },
    }],
  };
}

function match(overrides: Partial<Match> & Pick<Match, "id" | "home_team" | "away_team">): Match {
  const { id, home_team: homeTeam, away_team: awayTeam, ...rest } = overrides;
  return {
    id,
    season_id: "season",
    competition_id: "competition",
    nevobo_match_id: null,
    match_date: "2026-01-10",
    match_time: "20:00:00",
    location: "De Basis",
    home_team: homeTeam,
    away_team: awayTeam,
    home_score: 0,
    away_score: 0,
    match_sets: [],
    match_teams: [],
    ...rest,
  };
}

describe("association team grouping", () => {
  it("groups naturally and searches team, official name, and competition", () => {
    const dames10 = team("10", "Dames 10", "Hou Stand DS 10");
    const dames2 = team("2", "Dames 2", "Hou Stand DS 2");
    const heren = team("h", "Heren 1", "Hou Stand HS 1", 4);
    const result = groupAssociationTeams([dames10, heren, dames2], "divisie");

    expect(result.total).toBe(3);
    expect(result.competition.Dames.map((item) => item.name)).toEqual(["Dames 2", "Dames 10"]);
    expect(result.recreation.Heren.map((item) => item.name)).toEqual(["Heren 1"]);
    expect(groupAssociationTeams([dames10], "DS 10").total).toBe(1);
  });
});

describe("association match filters", () => {
  it("filters by status, team, side, location, and searchable score", () => {
    const dames = team("d1", "Dames 1", "Hou Stand DS 1");
    const played = match({
      id: "played",
      home_team: "Hou Stand DS 1",
      away_team: "Vives DS 2",
      home_score: 3,
      away_score: 1,
      match_teams: [{ id: 1, match_id: "played", team_id: "d1", side: "home", included_in_stats: true }],
    });
    const upcoming = match({
      id: "upcoming",
      match_date: "2026-02-01",
      location: "Sporthal Zuid",
      home_team: "Vives DS 2",
      away_team: "Hou Stand DS 1",
      match_teams: [{ id: 2, match_id: "upcoming", team_id: "d1", side: "away", included_in_stats: true }],
    });
    const views = buildAssociationMatchViews([played, upcoming], [dames]);

    expect(filterAssociationMatches(views, {
      status: "played",
      search: "3-1",
      teamId: "d1",
      side: "home",
      location: "De Basis",
      today: "2026-01-01",
    }).map((view) => view.match.id)).toEqual(["played"]);
    expect(filterAssociationMatches(views, {
      status: "upcoming",
      search: "zuid",
      teamId: "d1",
      side: "away",
      location: "all",
      today: "2026-01-01",
    }).map((view) => view.match.id)).toEqual(["upcoming"]);
  });
});

describe("association player roster", () => {
  it("keeps equal-priority primary roles and combines multi-team shirt numbers", () => {
    const player: Player = {
      id: "player",
      first_name: "Sam",
      last_name: "Jansen",
      gender: "X",
      player_roles: [
        { id: 1, player_id: "player", role: "S", priority: 1 },
        { id: 2, player_id: "player", role: "D", priority: 1 },
        { id: 3, player_id: "player", role: "B", priority: 2 },
      ],
    };
    const memberships: PlayerMembership[] = [
      { id: "one", player_id: "player", team_id: "d1", season_id: "season", shirt_number: 0, status: "active", joined_on: "2025-09-01", left_on: null, players: player, teams: { id: "d1", name: "Dames 1" } },
      { id: "two", player_id: "player", team_id: "x1", season_id: "season", shirt_number: 190, status: "active", joined_on: "2025-09-01", left_on: null, players: player, teams: { id: "x1", name: "Mix 1" } },
    ];
    const roster = buildAssociationPlayers(memberships);

    expect(roster).toHaveLength(1);
    expect(roster[0].primaryRoles).toEqual(["D", "S"]);
    expect(roster[0].playableRoles).toEqual(["B"]);
    expect(roster[0].teams.map((entry) => entry.shirtNumber)).toEqual([0, 190]);
    expect(filterAssociationPlayers(roster, { search: "#190", teamId: "all", role: "B", gender: "X" })).toHaveLength(1);
  });
});

describe("association statistics", () => {
  it("calculates champions, form, position facts, and set-point match facts", () => {
    const dames = team("d1", "Dames 1", "Hou Stand DS 1");
    const sweep = match({
      id: "sweep",
      home_team: "Hou Stand DS 1",
      away_team: "Vives DS 2",
      home_score: 3,
      away_score: 0,
      match_sets: [
        { id: 1, match_id: "sweep", set_number: 1, home_points: 25, away_points: 10 },
        { id: 2, match_id: "sweep", set_number: 2, home_points: 25, away_points: 10 },
        { id: 3, match_id: "sweep", set_number: 3, home_points: 25, away_points: 10 },
      ],
      match_teams: [{ id: 1, match_id: "sweep", team_id: "d1", side: "home", included_in_stats: true }],
    });
    const thriller = match({
      id: "thriller",
      match_date: "2026-01-17",
      home_team: "Compaen DS 1",
      away_team: "Hou Stand DS 1",
      home_score: 2,
      away_score: 3,
      match_sets: [
        { id: 4, match_id: "thriller", set_number: 1, home_points: 23, away_points: 25 },
        { id: 5, match_id: "thriller", set_number: 2, home_points: 25, away_points: 23 },
        { id: 6, match_id: "thriller", set_number: 3, home_points: 24, away_points: 26 },
        { id: 7, match_id: "thriller", set_number: 4, home_points: 25, away_points: 23 },
        { id: 8, match_id: "thriller", set_number: 5, home_points: 13, away_points: 15 },
      ],
      match_teams: [{ id: 2, match_id: "thriller", team_id: "d1", side: "away", included_in_stats: true }],
    });

    const stats = buildAssociationStats([dames], [sweep, thriller], "2026-01-01");

    expect(stats.matchesWon).toBe(2);
    expect(stats.longestStreak).toEqual({ teamName: "Dames 1", count: 2 });
    expect(stats.bestForm?.wins).toBe(2);
    expect(stats.positions[0]).toMatchObject({ teamName: "Dames 1", position: 1, champion: true });
    expect(stats.biggestWin).toMatchObject({ teamName: "Dames 1", difference: 45 });
    expect(stats.closestLongMatch).toMatchObject({ teamName: "Dames 1", difference: 10 });
  });
});
