import { describe, expect, it } from "vitest";
import { getTeamLoginDestination } from "@/lib/teamNavigation";

describe("getTeamLoginDestination", () => {
  const teamId = "team-a";
  const dashboard = "/team/team-a/dashboard";

  it("restores a protected page for the same team", () => {
    expect(getTeamLoginDestination(teamId, { from: "/team/team-a/wedstrijden/match-1?tab=lineup#set-2" }))
      .toBe("/team/team-a/wedstrijden/match-1?tab=lineup#set-2");
  });

  it("rejects a path for another team", () => {
    expect(getTeamLoginDestination(teamId, { from: "/team/team-b/beheer" })).toBe(dashboard);
  });

  it("rejects external and unknown paths", () => {
    expect(getTeamLoginDestination(teamId, { from: "//example.com/team/team-a/dashboard" })).toBe(dashboard);
    expect(getTeamLoginDestination(teamId, { from: "/team/team-a/not-a-page" })).toBe(dashboard);
  });

  it("uses the dashboard when no return path exists", () => {
    expect(getTeamLoginDestination(teamId, null)).toBe(dashboard);
  });
});
