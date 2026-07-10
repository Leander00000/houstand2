import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, CircleHelp, Minus, X } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { TeamPage } from "@/components/TeamPage";
import { Button } from "@/components/ui/Button";
import { PageState } from "@/components/ui/PageState";
import { queryKeys, useMemberships, usePresence, useTeam, useTeamMatches } from "@/data/queries";
import type { MatchPresence, PresenceStatus } from "@/domain/models";
import { isMembershipEligible } from "@/features/team-insights/readiness";
import "@/features/team-insights/team-insights.css";
import { useSeason } from "@/hooks/useSeason";
import { formatShortDate, todayInAmsterdam } from "@/lib/dates";
import { requireSupabase } from "@/lib/supabase";

const nextStatus: Record<PresenceStatus, PresenceStatus> = {
  unknown: "present",
  present: "uncertain",
  uncertain: "absent",
  absent: "unknown",
};

const statusLabels: Record<PresenceStatus, string> = {
  unknown: "Niet ingevuld",
  present: "Aanwezig",
  uncertain: "Niet zeker",
  absent: "Afwezig",
};

export function AttendancePage() {
  const { teamId = "" } = useParams<{ teamId: string }>();
  const { selectedSeasonId, selectedSeason } = useSeason();
  const teamQuery = useTeam(teamId, selectedSeasonId);
  const membershipsQuery = useMemberships(teamId, selectedSeasonId);
  const matchesQuery = useTeamMatches(teamId, selectedSeasonId);
  const presenceQuery = usePresence(teamId, selectedSeasonId);
  const queryClient = useQueryClient();
  const [showPast, setShowPast] = useState(false);
  const today = todayInAmsterdam();
  const setting = teamQuery.data?.team_season_settings?.[0];
  const teamName = setting?.nevobo_team_name ?? teamQuery.data?.name ?? "";
  const allMatches = matchesQuery.data ?? [];
  const upcoming = allMatches.filter((match) => match.match_date >= today);
  const past = allMatches.filter((match) => match.match_date < today);
  const matches = showPast ? [...past, ...upcoming] : upcoming;
  const memberships = (membershipsQuery.data ?? []).filter(
    (membership) => !matches.length || matches.some((match) => isMembershipEligible(membership, match.match_date)),
  );
  const statusByKey = new Map((presenceQuery.data ?? []).map((row) => [`${row.match_id}:${row.player_id}`, row.status]));
  const readOnly = selectedSeason?.status === "archived";

  const updatePresence = useMutation({
    mutationFn: async ({ matchId, playerId, status }: { matchId: string; playerId: string; status: PresenceStatus }) => {
      const client = requireSupabase();
      if (status === "unknown") {
        const { error } = await client.from("match_presence").delete().eq("match_id", matchId).eq("team_id", teamId).eq("player_id", playerId);
        if (error) throw error;
        return;
      }
      const { error } = await client.from("match_presence").upsert(
        { match_id: matchId, team_id: teamId, player_id: playerId, status },
        { onConflict: "match_id,team_id,player_id" },
      );
      if (error) throw error;
    },
    onMutate: async ({ matchId, playerId, status }) => {
      const key = queryKeys.presence(teamId, selectedSeasonId);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<MatchPresence[]>(key) ?? [];
      const exists = previous.some((row) => row.match_id === matchId && row.player_id === playerId);
      const next = status === "unknown"
        ? previous.filter((row) => row.match_id !== matchId || row.player_id !== playerId)
        : exists
          ? previous.map((row) => row.match_id === matchId && row.player_id === playerId ? { ...row, status } : row)
          : [...previous, { id: `pending-${matchId}-${playerId}`, match_id: matchId, team_id: teamId, player_id: playerId, status }];
      queryClient.setQueryData(key, next);
      return { key, previous };
    },
    onError: (error, _variables, context) => {
      if (context) queryClient.setQueryData(context.key, context.previous);
      toast.error(error instanceof Error ? error.message : "De aanwezigheid kon niet worden opgeslagen.");
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: queryKeys.presence(teamId, selectedSeasonId) }),
  });

  if (teamQuery.isLoading || membershipsQuery.isLoading || matchesQuery.isLoading || presenceQuery.isLoading) {
    return <TeamPage title="Aanwezigheid"><PageState type="loading" /></TeamPage>;
  }
  if (teamQuery.isError || membershipsQuery.isError || matchesQuery.isError || presenceQuery.isError) {
    return <TeamPage title="Aanwezigheid"><PageState type="error">De aanwezigheidslijst kon niet worden geladen.</PageState></TeamPage>;
  }

  return (
    <TeamPage
      title="Aanwezigheid"
      description={readOnly ? "Dit archiefseizoen is alleen-lezen." : "Tik op een status om te wisselen: aanwezig, niet zeker, afwezig en niet ingevuld."}
      actions={past.length ? <Button variant="secondary" size="small" onClick={() => setShowPast((value) => !value)}>{showPast ? "Verberg verleden" : `Toon verleden (${past.length})`}</Button> : undefined}
    >
      {matches.length === 0 || memberships.length === 0 ? <PageState type="empty">Er zijn geen wedstrijden of spelers voor deze selectie.</PageState> : (
        <>
          <div className="table-shell attendance-matrix-shell">
            <table className="table attendance-table attendance-matrix">
              <thead><tr><th>Speler</th>{matches.map((match, index) => {
                const opponent = match.home_team === teamName ? match.away_team : match.home_team;
                return <th key={match.id} title={`${match.home_team} – ${match.away_team}`}><Link to={`/team/${teamId}/wedstrijden/${match.id}`}><span className="mono">#{allMatches.findIndex((row) => row.id === match.id) + 1}</span><strong>{formatShortDate(match.match_date)}</strong><small>{index < past.length && showPast ? "Gespeeld" : match.home_team === teamName ? "Thuis" : "Uit"} · {opponent}</small></Link></th>;
              })}</tr></thead>
              <tbody>{memberships.map((membership) => (
                <tr key={membership.id}>
                  <td><strong>#{membership.shirt_number} {membership.players?.first_name}</strong><small>{membership.players?.last_name}</small></td>
                  {matches.map((match) => {
                    const eligible = isMembershipEligible(membership, match.match_date);
                    const status = statusByKey.get(`${match.id}:${membership.player_id}`) ?? "unknown";
                    return (
                      <td key={match.id}>
                        <button
                          type="button"
                          className={`presence-button status-${status}`}
                          disabled={readOnly || !eligible || updatePresence.isPending}
                          title={eligible ? statusLabels[status] : "Op deze datum geen teamlid"}
                          aria-label={`${membership.players?.first_name}: ${eligible ? statusLabels[status] : "niet inzetbaar"} op ${formatShortDate(match.match_date)}`}
                          onClick={() => updatePresence.mutate({ matchId: match.id, playerId: membership.player_id, status: nextStatus[status] })}
                        >
                          {!eligible || status === "unknown" ? <Minus aria-hidden="true" size={19} /> : status === "present" ? <Check aria-hidden="true" size={20} /> : status === "uncertain" ? <CircleHelp aria-hidden="true" size={20} /> : <X aria-hidden="true" size={20} />}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="presence-legend" aria-label="Legenda aanwezigheid">
            <span><Minus size={17} /> Niet ingevuld</span><span><Check size={17} /> Aanwezig</span><span><CircleHelp size={17} /> Niet zeker</span><span><X size={17} /> Afwezig</span>
          </div>
        </>
      )}
    </TeamPage>
  );
}
