import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Archive, CalendarDays, Lock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { PageState } from "@/components/ui/PageState";
import { queryKeys } from "@/data/queries";
import { ManagementMessage } from "@/features/management/ManagementMessage";
import type { SeasonRolloverDraft } from "@/features/management/managementTypes";
import { managementKeys } from "@/features/management/managementQueries";
import { useSeason } from "@/hooks/useSeason";
import { requireSupabase } from "@/lib/supabase";

const blankDraft = (): SeasonRolloverDraft => ({ name: "", startDate: "", endDate: "" });

export function SeasonRollover() {
  const { seasons, isLoading, selectSeason } = useSeason();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<SeasonRolloverDraft>(blankDraft);
  const [prepared, setPrepared] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const activeSeason = seasons.find((season) => season.status === "active") ?? null;

  const changeDraft = (value: SeasonRolloverDraft) => {
    setDraft(value);
    setPrepared(false);
    setAcknowledged(false);
  };

  const rollover = useMutation({
    mutationFn: async () => {
      if (!activeSeason) throw new Error("Er is geen actief seizoen om af te ronden.");
      if (!draft.name.trim()) throw new Error("Vul de naam van het nieuwe seizoen in.");
      if (draft.endDate && draft.startDate && draft.endDate < draft.startDate) throw new Error("De einddatum kan niet voor de startdatum liggen.");
      if (!acknowledged) throw new Error("Bevestig eerst dat het huidige seizoen wordt gearchiveerd.");
      const { data, error } = await requireSupabase().rpc("finalize_season", {
        new_season_name: draft.name.trim(),
        new_start_date: draft.startDate || null,
        new_end_date: draft.endDate || null,
      });
      if (error) throw error;
      if (typeof data !== "string") throw new Error("Het nieuwe seizoen is aangemaakt, maar de selectie kon niet worden bijgewerkt.");
      return data;
    },
    onSuccess: async (seasonId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.seasons }),
        queryClient.invalidateQueries({ queryKey: ["teams"] }),
        queryClient.invalidateQueries({ queryKey: ["memberships"] }),
        queryClient.invalidateQueries({ queryKey: managementKeys.adminTeams(null) }),
      ]);
      selectSeason(seasonId);
      toast.success(`Nieuw seizoen “${draft.name.trim()}” is actief.`);
      setDraft(blankDraft());
      setPrepared(false);
      setAcknowledged(false);
    },
  });

  if (isLoading) return <PageState type="loading" />;

  return (
    <div className="section-stack">
      <Card>
        <CardHeader description="Gearchiveerde seizoenen blijven definitief alleen-lezen; wedstrijden, aanwezigheid en opstellingen blijven behouden.">
          Seizoenen
        </CardHeader>
        <div className="grid" style={{ gap: 8 }}>
          {seasons.map((season) => (
            <div key={season.id} style={{ display: "flex", minHeight: 52, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "9px 11px", border: "1px solid var(--border)", borderRadius: 10 }}>
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 9 }}>
                <Badge tone={season.status}>{season.status === "active" ? "Actief" : season.status === "planning" ? "Planning" : "Gearchiveerd"}</Badge>
                <strong>{season.name}</strong>
                {season.start_date || season.end_date ? <span className="muted">{season.start_date ?? "?"} – {season.end_date ?? "?"}</span> : null}
              </div>
              {season.status === "archived" ? <span className="muted" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><Lock size={14} aria-hidden="true" /> alleen-lezen</span> : null}
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <CardHeader description="De overgang archiveert het actieve seizoen en kopieert teams, instellingen en alle actieve spelers naar het nieuwe seizoen.">
          Seizoensovergang
        </CardHeader>
        {!activeSeason ? <ManagementMessage tone="warning">Er is geen actief seizoen. De overgang kan daarom niet worden uitgevoerd.</ManagementMessage> : null}
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
          <label htmlFor="rollover-name">
            <span className="label">Naam nieuw seizoen</span>
            <input id="rollover-name" className="input" disabled={!activeSeason || rollover.isPending} value={draft.name} onChange={(event) => changeDraft({ ...draft, name: event.target.value })} placeholder="Bijv. 2026-2027" />
          </label>
          <label htmlFor="rollover-start">
            <span className="label">Startdatum</span>
            <input id="rollover-start" className="input" type="date" disabled={!activeSeason || rollover.isPending} value={draft.startDate} onChange={(event) => changeDraft({ ...draft, startDate: event.target.value })} />
          </label>
          <label htmlFor="rollover-end">
            <span className="label">Einddatum</span>
            <input id="rollover-end" className="input" type="date" disabled={!activeSeason || rollover.isPending} value={draft.endDate} onChange={(event) => changeDraft({ ...draft, endDate: event.target.value })} />
          </label>
        </div>

        <div className="grid" style={{ gap: 8, marginTop: 18 }}>
          <label style={{ display: "flex", minHeight: 44, alignItems: "center", gap: 10 }}><input type="checkbox" checked readOnly /> Teams en teaminstellingen meenemen</label>
          <label style={{ display: "flex", minHeight: 44, alignItems: "center", gap: 10 }}><input type="checkbox" checked readOnly /> Actieve spelers met hun huidige shirtnummers meenemen</label>
          <label style={{ display: "flex", minHeight: 44, alignItems: "center", gap: 10 }}><input type="checkbox" checked readOnly /> Synchronisatie in het nieuwe seizoen eerst uit laten staan</label>
        </div>

        {!prepared ? (
          <Button style={{ marginTop: 18 }} disabled={!activeSeason || !draft.name.trim()} onClick={() => setPrepared(true)}>
            <ShieldCheck size={17} aria-hidden="true" /> Overgang controleren
          </Button>
        ) : (
          <div style={{ marginTop: 18, padding: 16, border: "1px solid rgba(245, 158, 11, 0.32)", borderRadius: 12, background: "var(--warning-soft)" }}>
            <p style={{ margin: 0 }}>
              <strong>{activeSeason?.name}</strong> wordt gearchiveerd. <strong>{draft.name.trim()}</strong> wordt direct het actieve seizoen.
            </p>
            <label style={{ display: "flex", minHeight: 48, alignItems: "center", gap: 10, marginTop: 12 }}>
              <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
              <span>Ik begrijp dat het huidige seizoen daarna alleen-lezen is.</span>
            </label>
            <div className="filter-row" style={{ margin: "12px 0 0" }}>
              <Button variant="danger" disabled={!acknowledged || rollover.isPending} onClick={() => rollover.mutate()}>
                <Archive size={17} aria-hidden="true" /> {rollover.isPending ? "Overgang uitvoeren…" : "Definitief uitvoeren"}
              </Button>
              <Button variant="ghost" disabled={rollover.isPending} onClick={() => { setPrepared(false); setAcknowledged(false); }}>
                <CalendarDays size={17} aria-hidden="true" /> Terug
              </Button>
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
