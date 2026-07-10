import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { PageState } from "@/components/ui/PageState";
import type { Competition } from "@/domain/models";
import { SET_COUNT_OPTIONS } from "@/features/management/managementConfig";
import { managementKeys, useCompetitions } from "@/features/management/managementQueries";
import { requireSupabase } from "@/lib/supabase";

interface CompetitionManagerProps {
  seasonId: string | null;
  readOnly: boolean;
}

interface CompetitionDraft {
  name: string;
  sourceUrl: string;
  setCount: string;
}

const blankCompetition = (): CompetitionDraft => ({ name: "", sourceUrl: "", setCount: "4" });

export function CompetitionManager({ seasonId, readOnly }: CompetitionManagerProps) {
  const query = useCompetitions(seasonId);
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<CompetitionDraft>(blankCompetition);
  const [edits, setEdits] = useState<Record<string, CompetitionDraft>>({});

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: managementKeys.competitions(seasonId) }),
      queryClient.invalidateQueries({ queryKey: managementKeys.adminTeams(seasonId) }),
    ]);
  };

  const createCompetition = useMutation({
    mutationFn: async () => {
      if (!seasonId) throw new Error("Kies eerst een seizoen.");
      if (!draft.name.trim()) throw new Error("Vul een competitienaam in.");
      const { error } = await requireSupabase().from("competitions").insert({
        season_id: seasonId,
        name: draft.name.trim(),
        source_url: draft.sourceUrl.trim() || null,
        set_count: Number(draft.setCount),
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Competitie toegevoegd.");
      setDraft(blankCompetition());
      await refresh();
    },
  });

  const updateCompetition = useMutation({
    mutationFn: async (competition: Competition) => {
      const value = edits[competition.id] ?? { name: competition.name, sourceUrl: competition.source_url ?? "", setCount: String(competition.set_count) };
      if (!value.name.trim()) throw new Error("De competitienaam mag niet leeg zijn.");
      const { error } = await requireSupabase().from("competitions").update({
        name: value.name.trim(),
        source_url: value.sourceUrl.trim() || null,
        set_count: Number(value.setCount),
      }).eq("id", competition.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Competitie bijgewerkt.");
      await refresh();
    },
  });

  const deleteCompetition = useMutation({
    mutationFn: async (competition: Competition) => {
      if (!window.confirm(`Competitie “${competition.name}” verwijderen? Teams raken hun koppeling kwijt; wedstrijden blijven behouden.`)) return false;
      const { error } = await requireSupabase().from("competitions").delete().eq("id", competition.id);
      if (error) throw error;
      return true;
    },
    onSuccess: async (deleted) => {
      if (!deleted) return;
      toast.success("Competitie verwijderd.");
      await refresh();
    },
  });

  const editFor = (competition: Competition): CompetitionDraft => edits[competition.id] ?? {
    name: competition.name,
    sourceUrl: competition.source_url ?? "",
    setCount: String(competition.set_count),
  };

  const updateEdit = (competition: Competition, value: CompetitionDraft) => {
    setEdits((current) => ({ ...current, [competition.id]: value }));
  };

  if (!seasonId) return <PageState type="empty" title="Kies een seizoen">Competities worden per seizoen ingericht.</PageState>;
  if (query.isLoading) return <PageState type="loading" />;

  return (
    <Card>
      <CardHeader description="Een competitie bevat de bronlink die door één of meer teams kan worden gebruikt.">
        Competities
      </CardHeader>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", alignItems: "end" }}>
        <label htmlFor="new-competition-name">
          <span className="label">Naam</span>
          <input id="new-competition-name" className="input" disabled={readOnly} value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="Bijv. Mix 2A" />
        </label>
        <label htmlFor="new-competition-url">
          <span className="label">Competitielink</span>
          <input id="new-competition-url" className="input" type="url" disabled={readOnly} value={draft.sourceUrl} onChange={(event) => setDraft({ ...draft, sourceUrl: event.target.value })} placeholder="https://www.volleybal.nl/competitie/poule/…" />
        </label>
        <label htmlFor="new-competition-sets">
          <span className="label">Sets</span>
          <select id="new-competition-sets" className="select" disabled={readOnly} value={draft.setCount} onChange={(event) => setDraft({ ...draft, setCount: event.target.value })}>
            {SET_COUNT_OPTIONS.map((count) => <option key={count} value={count}>{count}</option>)}
          </select>
        </label>
        <Button disabled={readOnly || createCompetition.isPending || !draft.name.trim()} onClick={() => createCompetition.mutate()}>
          <Plus size={17} aria-hidden="true" /> Toevoegen
        </Button>
      </div>

      <div className="grid" style={{ gap: 8, marginTop: 18 }}>
        {(query.data ?? []).map((competition) => {
          const value = editFor(competition);
          return (
            <div key={competition.id} className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", alignItems: "center", padding: 10, border: "1px solid var(--border)", borderRadius: 10 }}>
              <input className="input" aria-label={`Naam van ${competition.name}`} disabled={readOnly} value={value.name} onChange={(event) => updateEdit(competition, { ...value, name: event.target.value })} />
              <input className="input" type="url" aria-label={`Competitielink van ${competition.name}`} disabled={readOnly} value={value.sourceUrl} onChange={(event) => updateEdit(competition, { ...value, sourceUrl: event.target.value })} />
              <select className="select" aria-label={`Aantal sets van ${competition.name}`} disabled={readOnly} value={value.setCount} onChange={(event) => updateEdit(competition, { ...value, setCount: event.target.value })}>
                {SET_COUNT_OPTIONS.map((count) => <option key={count} value={count}>{count}</option>)}
              </select>
              <div style={{ display: "flex", gap: 4 }}>
                <Button size="icon" variant="ghost" disabled={readOnly || updateCompetition.isPending} aria-label={`${competition.name} opslaan`} onClick={() => updateCompetition.mutate(competition)}><Save size={17} aria-hidden="true" /></Button>
                <Button size="icon" variant="ghost" disabled={readOnly || deleteCompetition.isPending} aria-label={`${competition.name} verwijderen`} onClick={() => deleteCompetition.mutate(competition)}><Trash2 size={17} aria-hidden="true" /></Button>
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
