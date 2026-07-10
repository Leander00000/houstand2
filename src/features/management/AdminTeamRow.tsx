import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Edit3, RefreshCw, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import type { Competition, TeamSeasonSettings } from "@/domain/models";
import { TeamAccessCodeForm } from "@/features/management/TeamAccessCodeForm";
import { TeamSeasonFields, type TeamSettingsDraft } from "@/features/management/TeamSeasonFields";
import type { ManagedTeam } from "@/features/management/managementTypes";
import { requireSupabase } from "@/lib/supabase";

interface AdminTeamRowProps {
  team: ManagedTeam;
  seasonId: string | null;
  competitions: Competition[];
  readOnly: boolean;
  onRefresh: () => Promise<void>;
  onDelete: (team: ManagedTeam) => void;
}

function settingsDraft(setting: TeamSeasonSettings | undefined): TeamSettingsDraft {
  return {
    competitionId: setting?.competition_id ?? "",
    nevoboTeamName: setting?.nevobo_team_name ?? "",
    setCount: String(setting?.set_count ?? 4),
    minFemale: String(setting?.min_female ?? 3),
    playingSystem: setting?.playing_system ?? "2S",
    hasLibero: setting?.has_libero ?? false,
    syncEnabled: setting?.sync_enabled ?? true,
  };
}

export function AdminTeamRow({ team, seasonId, competitions, readOnly, onRefresh, onDelete }: AdminTeamRowProps) {
  const setting = team.team_season_settings?.find((item) => !seasonId || item.season_id === seasonId);
  const [editing, setEditing] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [name, setName] = useState(team.name);
  const [draft, setDraft] = useState<TeamSettingsDraft>(() => settingsDraft(setting));
  const activePlayers = (team.player_season_memberships ?? []).filter((membership) => membership.status === "active" && (!seasonId || membership.season_id === seasonId)).length;
  const competition = competitions.find((item) => item.id === setting?.competition_id);

  const save = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error("De teamnaam mag niet leeg zijn.");
      const client = requireSupabase();
      const { error: teamError } = await client.from("teams").update({ name: name.trim() }).eq("id", team.id);
      if (teamError) throw teamError;
      if (seasonId) {
        const { error: settingsError } = await client.from("team_season_settings").upsert({
          team_id: team.id,
          season_id: seasonId,
          competition_id: draft.competitionId || null,
          nevobo_team_name: draft.nevoboTeamName.trim() || null,
          set_count: Number(draft.setCount),
          min_female: Number(draft.minFemale),
          playing_system: draft.playingSystem,
          has_libero: draft.hasLibero,
          sync_enabled: draft.syncEnabled,
        }, { onConflict: "team_id,season_id" });
        if (settingsError) throw settingsError;
      }
    },
    onSuccess: async () => {
      toast.success(`${name.trim()} bijgewerkt.`);
      setEditing(false);
      await onRefresh();
    },
  });

  const sync = useMutation({
    mutationFn: async () => {
      if (!seasonId) throw new Error("Kies eerst een seizoen.");
      const { data, error } = await requireSupabase().functions.invoke("nevobo-sync", {
        body: {
          action: "sync",
          mode: "team",
          teamId: team.id,
          seasonId,
          competitionId: setting?.competition_id ?? undefined,
          nevoboTeamName: setting?.nevobo_team_name ?? undefined,
          setCount: setting?.set_count,
          sourceUrl: competition?.source_url ?? undefined,
          pouleUrl: competition?.source_url ?? undefined,
        },
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error ?? "Synchroniseren mislukt.");
      if (typeof data?.matchCount === "number") return data.matchCount;
      if (typeof data?.matches === "number") return data.matches;
      if (Array.isArray(data?.matches)) return data.matches.length;
      return null;
    },
    onSuccess: async (count) => {
      toast.success(count === null ? "Team gesynchroniseerd." : `${count} wedstrijden gesynchroniseerd.`);
      await onRefresh();
    },
  });

  return (
    <Card>
      <CardHeader
        description={`${activePlayers} actieve spelers${competition ? ` · ${competition.name}` : " · geen competitie"}`}
        action={(
          <div style={{ display: "flex", gap: 4 }}>
            <Button size="icon" variant="ghost" disabled={readOnly} aria-label={`${team.name} bewerken`} onClick={() => setEditing(true)}><Edit3 size={17} aria-hidden="true" /></Button>
            <Button size="icon" variant="ghost" disabled={readOnly || sync.isPending || !setting?.sync_enabled} aria-label={`${team.name} synchroniseren`} onClick={() => sync.mutate()}><RefreshCw size={17} aria-hidden="true" /></Button>
            <Button size="icon" variant="ghost" disabled={readOnly} aria-label={`${team.name} verwijderen`} onClick={() => onDelete(team)}><Trash2 size={17} aria-hidden="true" /></Button>
          </div>
        )}
      >
        {team.name}
      </CardHeader>

      {!editing ? (
        <div className="filter-row" style={{ marginBottom: 0 }}>
          <Badge tone={setting ? "active" : "planning"}>{setting ? "Seizoen ingesteld" : "Nog niet ingesteld"}</Badge>
          {setting?.nevobo_team_name ? <Badge>{setting.nevobo_team_name}</Badge> : null}
          {setting ? <Badge>{setting.set_count} sets · min. {setting.min_female} V · {setting.playing_system}</Badge> : null}
          <Button size="small" variant="secondary" onClick={() => setShowCode((current) => !current)}>{showCode ? "Codeformulier sluiten" : "Teamcode opnieuw instellen"}</Button>
        </div>
      ) : (
        <div className="section-stack">
          <label htmlFor={`admin-team-name-${team.id}`}>
            <span className="label">Teamnaam</span>
            <input id={`admin-team-name-${team.id}`} className="input" value={name} onChange={(event) => setName(event.target.value)} />
          </label>
          <TeamSeasonFields idPrefix={`admin-team-${team.id}`} value={draft} onChange={setDraft} competitions={competitions} disabled={readOnly} />
          <div className="filter-row" style={{ marginBottom: 0 }}>
            <Button disabled={save.isPending || !name.trim()} onClick={() => save.mutate()}><Save size={17} aria-hidden="true" /> {save.isPending ? "Opslaan…" : "Opslaan"}</Button>
            <Button variant="ghost" onClick={() => setEditing(false)}><X size={17} aria-hidden="true" /> Annuleren</Button>
          </div>
        </div>
      )}

      {showCode ? (
        <div style={{ marginTop: 18, paddingTop: 18, borderTop: "1px solid var(--border)" }}>
          <TeamAccessCodeForm teamId={team.id} requireCurrent={false} compact onSaved={() => setShowCode(false)} />
        </div>
      ) : null}
    </Card>
  );
}
