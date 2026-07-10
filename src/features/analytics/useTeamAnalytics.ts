import { useMemo } from "react";
import { useParams } from "react-router-dom";
import {
  useCompetitionMatches,
  useLineups,
  useMemberships,
  usePresence,
  useTeam,
  useTeamMatches,
} from "@/data/queries";
import { useGraphVisibility } from "@/features/analytics/queries";
import { playersFromMemberships, type AnalyticsContext } from "@/features/analytics/types";
import { useSeason } from "@/hooks/useSeason";

export function useTeamAnalytics() {
  const { teamId = "" } = useParams<{ teamId: string }>();
  const { selectedSeasonId } = useSeason();
  const teamQuery = useTeam(teamId, selectedSeasonId);
  const teamMatchesQuery = useTeamMatches(teamId, selectedSeasonId);
  const membershipsQuery = useMemberships(teamId, selectedSeasonId);
  const presenceQuery = usePresence(teamId, selectedSeasonId);
  const lineupsQuery = useLineups(teamId, selectedSeasonId);
  const visibilityQuery = useGraphVisibility(teamId);
  const setting = teamQuery.data?.team_season_settings?.[0];
  const poolMatchesQuery = useCompetitionMatches(selectedSeasonId, setting?.competition_id ?? null);

  const context = useMemo<AnalyticsContext | null>(() => {
    if (!teamQuery.data) return null;
    return {
      teamId,
      teamName: setting?.nevobo_team_name ?? teamQuery.data.name,
      setCount: setting?.set_count ?? 4,
      minFemale: setting?.min_female ?? 3,
      teamMatches: teamMatchesQuery.data ?? [],
      poolMatches: poolMatchesQuery.data ?? [],
      players: playersFromMemberships(membershipsQuery.data ?? []),
      presence: presenceQuery.data ?? [],
      lineups: lineupsQuery.data ?? [],
    };
  }, [
    lineupsQuery.data,
    membershipsQuery.data,
    poolMatchesQuery.data,
    presenceQuery.data,
    setting,
    teamId,
    teamMatchesQuery.data,
    teamQuery.data,
  ]);

  return {
    context,
    visibility: visibilityQuery.data ?? [],
    isLoading: teamQuery.isLoading
      || teamMatchesQuery.isLoading
      || poolMatchesQuery.isLoading
      || membershipsQuery.isLoading
      || presenceQuery.isLoading
      || lineupsQuery.isLoading
      || visibilityQuery.isLoading,
    isError: teamQuery.isError
      || teamMatchesQuery.isError
      || poolMatchesQuery.isError
      || membershipsQuery.isError
      || presenceQuery.isError
      || lineupsQuery.isError,
  };
}
