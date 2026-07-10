import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, Check, StickyNote } from "lucide-react";
import { toast } from "sonner";
import { Card, CardHeader } from "@/components/ui/Card";
import { matchDetailKeys } from "@/features/match-detail/useMatchDetailData";
import { requireSupabase } from "@/lib/supabase";

interface MatchNotesEditorProps {
  matchId: string;
  teamId: string;
  seasonId: string;
  initialNotes: string;
  readOnly: boolean;
}

export function MatchNotesEditor({ matchId, teamId, seasonId, initialNotes, readOnly }: MatchNotesEditorProps) {
  const [notes, setNotes] = useState(initialNotes);
  const queryClient = useQueryClient();
  const saveMutation = useMutation({
    mutationFn: async (value: string) => {
      const { error } = await requireSupabase().from("match_notes").upsert(
        { match_id: matchId, team_id: teamId, notes: value },
        { onConflict: "match_id,team_id" },
      );
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: matchDetailKeys.notes(teamId, seasonId) }),
    onError: () => toast.error("Notities opslaan is mislukt."),
  });
  const { mutate, isPending, isSuccess } = saveMutation;

  useEffect(() => {
    if (readOnly || notes === initialNotes) return;
    const timeout = window.setTimeout(() => mutate(notes), 700);
    return () => window.clearTimeout(timeout);
  }, [initialNotes, mutate, notes, readOnly]);

  return (
    <Card>
      <CardHeader
        description="Tactische aandachtspunten en opmerkingen voor de volgende keer."
        action={readOnly ? <span className="match-save-state"><Archive size={14} aria-hidden="true" /> Alleen-lezen</span> : isPending ? <span className="match-save-state">Opslaan…</span> : isSuccess && notes === initialNotes ? <span className="match-save-state is-saved"><Check size={14} aria-hidden="true" /> Opgeslagen</span> : undefined}
      >
        <span className="match-card-title"><StickyNote size={17} aria-hidden="true" /> Notities</span>
      </CardHeader>
      <label className="sr-only" htmlFor={`match-notes-${matchId}`}>Wedstrijdnotities</label>
      <textarea
        className="textarea match-notes-textarea"
        id={`match-notes-${matchId}`}
        value={notes}
        disabled={readOnly}
        placeholder="Bijv. hun spelverdeler serveert zwak, blokkeer positie 4…"
        onChange={(event) => setNotes(event.target.value)}
      />
    </Card>
  );
}
