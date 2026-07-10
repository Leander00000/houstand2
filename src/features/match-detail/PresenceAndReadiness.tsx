import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, CircleHelp, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Card, CardHeader } from "@/components/ui/Card";
import type { PresenceStatus } from "@/domain/models";
import { computeMatchReadiness } from "@/features/match-detail/logic";
import type { MatchPlayer, PlayingSystem, PresenceByPlayer } from "@/features/match-detail/types";
import { matchDetailKeys } from "@/features/match-detail/useMatchDetailData";
import { requireSupabase } from "@/lib/supabase";

const nextStatus: Record<PresenceStatus, PresenceStatus> = {
  unknown: "present",
  present: "uncertain",
  uncertain: "absent",
  absent: "unknown",
};

const statusLabels: Record<PresenceStatus, string> = {
  unknown: "Onbekend",
  present: "Aanwezig",
  uncertain: "Niet zeker",
  absent: "Afwezig",
};

interface PresenceAndReadinessProps {
  matchId: string;
  teamId: string;
  players: MatchPlayer[];
  presence: PresenceByPlayer;
  setPresence: React.Dispatch<React.SetStateAction<PresenceByPlayer>>;
  playingSystem: PlayingSystem;
  hasLibero: boolean;
  minFemale: number;
  teamNames: string[];
  readOnly: boolean;
}

function StatusIcon({ status }: { status: PresenceStatus }) {
  if (status === "present") return <CheckCircle2 size={15} aria-hidden="true" />;
  if (status === "uncertain") return <CircleHelp size={15} aria-hidden="true" />;
  if (status === "absent") return <XCircle size={15} aria-hidden="true" />;
  return <span className="match-status-dot" aria-hidden="true">·</span>;
}

export function PresenceAndReadiness({
  matchId,
  teamId,
  players,
  presence,
  setPresence,
  playingSystem,
  hasLibero,
  minFemale,
  teamNames,
  readOnly,
}: PresenceAndReadinessProps) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async ({ playerId, status }: { playerId: string; status: PresenceStatus }) => {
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
    onSuccess: () => queryClient.invalidateQueries({ queryKey: matchDetailKeys.presence(matchId, teamId) }),
  });

  const readiness = computeMatchReadiness(players, presence, { playingSystem, hasLibero, minFemale, teamNames });
  const activeIssues = readiness.status === "problem" ? readiness.possible.issues : readiness.current.issues;
  const counts = players.reduce<Record<PresenceStatus, number>>((result, player) => {
    result[presence[player.id] ?? "unknown"] += 1;
    return result;
  }, { unknown: 0, present: 0, uncertain: 0, absent: 0 });

  const cycle = (playerId: string) => {
    if (readOnly || mutation.isPending) return;
    const previous = presence[playerId] ?? "unknown";
    const status = nextStatus[previous];
    setPresence((current) => ({ ...current, [playerId]: status }));
    mutation.mutate({ playerId, status }, {
      onError: () => {
        setPresence((current) => ({ ...current, [playerId]: previous }));
        toast.error("Aanwezigheid opslaan is mislukt.");
      },
    });
  };

  return (
    <div className="match-detail-stack">
      <Card>
        <CardHeader description={readOnly ? "Dit archiefseizoen is alleen-lezen." : "Tik op een speler om de status te wijzigen."}>Aanwezigheid</CardHeader>
        <div className="match-presence-grid">
          {players.map((player) => {
            const status = presence[player.id] ?? "unknown";
            return (
              <button
                className={`match-presence-player status-${status}`}
                type="button"
                key={player.id}
                disabled={readOnly || mutation.isPending}
                aria-label={`${player.name}: ${statusLabels[status]}. Tik om te wijzigen.`}
                onClick={() => cycle(player.id)}
              >
                <span><strong>#{player.shirtNumber}</strong> {player.name}</span>
                <span className="match-presence-status"><StatusIcon status={status} /> {statusLabels[status]}</span>
              </button>
            );
          })}
        </div>
        <p className="match-presence-counts">{counts.present} aanwezig · {counts.uncertain} onzeker · {counts.absent} afwezig · {counts.unknown} onbekend</p>
      </Card>

      <Card className="match-readiness-card">
        <CardHeader action={<span className={`match-readiness-badge is-${readiness.status}`}>{readiness.status === "ready" ? "Klaar" : readiness.status === "possible" ? "Mogelijk" : "Probleem"}</span>}>
          <span className="match-card-title"><Users size={17} aria-hidden="true" /> Beschikbaarheid</span>
        </CardHeader>
        <div className="match-readiness-snapshots">
          <div><small>Nu</small><strong>{readiness.current.playerCount} spelers</strong>{readiness.isMixed ? <span>{readiness.current.femaleCount}/{readiness.minFemale} vrouwen</span> : null}</div>
          <div><small>Met open reacties</small><strong>{readiness.possible.playerCount} spelers</strong>{readiness.isMixed ? <span>{readiness.possible.femaleCount}/{readiness.minFemale} vrouwen</span> : null}</div>
        </div>
        {activeIssues.length > 0 ? (
          <div className="match-readiness-issues">
            {activeIssues.map((issue) => <p key={issue}><AlertTriangle size={15} aria-hidden="true" /> {issue}</p>)}
          </div>
        ) : <p className="match-readiness-ok"><CheckCircle2 size={15} aria-hidden="true" /> Alle criteria zijn gehaald.</p>}
      </Card>
    </div>
  );
}
