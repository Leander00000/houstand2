import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { PageState } from "@/components/ui/PageState";
import { AdminTeamRow } from "@/features/management/AdminTeamRow";
import { CompetitionManager } from "@/features/management/CompetitionManager";
import { TeamSeasonFields, type TeamSettingsDraft } from "@/features/management/TeamSeasonFields";
import { managementKeys, useAdminTeams, useCompetitions } from "@/features/management/managementQueries";
import type { ManagedTeam } from "@/features/management/managementTypes";
import { requireSupabase } from "@/lib/supabase";

interface AdminTeamsManagerProps {
  seasonId: string | null;
  readOnly: boolean;
}

const blankSettings = (): TeamSettingsDraft => ({
  competitionId: "",
  nevoboTeamName: "",
  setCount: "4",
  minFemale: "3",
  playingSystem: "2S",
  hasLibero: false,
  syncEnabled: true,
});

export function AdminTeamsManager({ seasonId, readOnly }: AdminTeamsManagerProps) {
  const teamsQuery = useAdminTeams(seasonId);
  const competitionsQuery = useCompetitions(seasonId);
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [settings, setSettings] = useState<TeamSettingsDraft>(blankSettings);
  const competitions = competitionsQuery.data ?? [];

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: managementKeys.adminTeams(seasonId) }),
      queryClient.invalidateQueries({ queryKey: managementKeys.competitions(seasonId) }),
      queryClient.invalidateQueries({ queryKey: ["teams"] }),
      queryClient.invalidateQueries({ queryKey: ["matches"] }),
      queryClient.invalidateQueries({ queryKey: managementKeys.monitoring }),
    ]);
  };

  const createTeam = useMutation({
    mutationFn: async () => {
      if (!seasonId) throw new Error("Kies eerst een seizoen.");
      if (!name.trim()) throw new Error("Vul een teamnaam in.");
      if (accessCode.trim().length < 4) throw new Error("De teamcode moet minstens vier tekens hebben.");
      const client = requireSupabase();
      const { data: team, error: teamError } = await client.from("teams").insert({ name: name.trim() }).select("id").single();
      if (teamError) throw teamError;

      try {
        const { error: settingsError } = await client.from("team_season_settings").insert({
          team_id: team.id,
          season_id: seasonId,
          competition_id: settings.competitionId || null,
          nevobo_team_name: settings.nevoboTeamName.trim() || null,
          set_count: Number(settings.setCount),
          min_female: Number(settings.minFemale),
          playing_system: settings.playingSystem,
          has_libero: settings.hasLibero,
          sync_enabled: settings.syncEnabled,
        });
        if (settingsError) throw settingsError;

        const { data, error: codeError } = await client.functions.invoke("verify-team-code", {
          body: { action: "update", teamId: team.id, team_id: team.id, newCode: accessCode.trim() },
        });
        if (codeError) throw codeError;
        if (!data?.success) throw new Error(data?.error ?? "De teamcode kon niet worden ingesteld.");
      } catch (error) {
        await client.from("teams").delete().eq("id", team.id);
        throw error;
      }
    },
    onSuccess: async () => {
      toast.success("Team toegevoegd.");
      setName("");
      setAccessCode("");
      setSettings(blankSettings());
      await refresh();
    },
  });

  const deleteTeam = useMutation({
    mutationFn: async (team: ManagedTeam) => {
      if (readOnly) throw new Error("Een team kan niet vanuit een gearchiveerd seizoen worden verwijderd.");
      const client = requireSupabase();
      const { data: archivedSeasons, error: seasonError } = await client
        .from("seasons")
        .select("id")
        .eq("status", "archived");
      if (seasonError) throw seasonError;
      if ((archivedSeasons ?? []).length > 0) {
        const { data: archivedSetting, error: historyError } = await client
          .from("team_season_settings")
          .select("id")
          .eq("team_id", team.id)
          .in("season_id", (archivedSeasons ?? []).map((season) => season.id))
          .limit(1)
          .maybeSingle();
        if (historyError) throw historyError;
        if (archivedSetting) {
          throw new Error("Dit team heeft gearchiveerde seizoenshistorie en kan daarom niet definitief worden verwijderd.");
        }
      }

      const confirmed = window.confirm(`Team “${team.name}” definitief verwijderen? Dit kan alleen voor een team zonder gearchiveerde historie. Actieve lidmaatschappen, aanwezigheid, opstellingen en instellingen van dit team worden verwijderd.`);
      if (!confirmed) return false;
      const { error } = await client.from("teams").delete().eq("id", team.id);
      if (error) throw error;
      return true;
    },
    onSuccess: async (deleted) => {
      if (!deleted) return;
      toast.success("Team verwijderd.");
      await refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Het team kon niet worden verwijderd."),
  });

  if (!seasonId) return <PageState type="empty" title="Kies een seizoen">Teams worden voor het gekozen seizoen ingericht.</PageState>;
  if (teamsQuery.isLoading || competitionsQuery.isLoading) return <PageState type="loading" />;
  if (teamsQuery.isError || competitionsQuery.isError) return <PageState type="error" />;

  return (
    <div className="section-stack">
      <CompetitionManager seasonId={seasonId} readOnly={readOnly} />

      <Card>
        <CardHeader description="De gekozen code wordt gehasht opgeslagen en is later niet terug te lezen.">
          Nieuw team
        </CardHeader>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
          <label htmlFor="new-admin-team-name">
            <span className="label">Teamnaam</span>
            <input id="new-admin-team-name" className="input" disabled={readOnly} value={name} onChange={(event) => setName(event.target.value)} placeholder="Bijv. Hou Stand HS 1" />
          </label>
          <label htmlFor="new-admin-team-code">
            <span className="label">Teamcode</span>
            <input id="new-admin-team-code" className="input" type="password" autoComplete="new-password" minLength={4} disabled={readOnly} value={accessCode} onChange={(event) => setAccessCode(event.target.value)} placeholder="Minstens 4 tekens" />
          </label>
        </div>
        <div style={{ marginTop: 16 }}>
          <TeamSeasonFields idPrefix="new-admin-team" value={settings} onChange={setSettings} competitions={competitions} disabled={readOnly} />
        </div>
        <Button style={{ marginTop: 18 }} disabled={readOnly || createTeam.isPending || !name.trim() || accessCode.trim().length < 4} onClick={() => createTeam.mutate()}>
          <Plus size={17} aria-hidden="true" /> {createTeam.isPending ? "Toevoegen…" : "Team toevoegen"}
        </Button>
      </Card>

      <div className="grid">
        {(teamsQuery.data ?? []).map((team) => (
          <AdminTeamRow
            key={`${team.id}:${seasonId}`}
            team={team}
            seasonId={seasonId}
            competitions={competitions}
            readOnly={readOnly}
            onRefresh={refresh}
            onDelete={(item) => deleteTeam.mutate(item)}
          />
        ))}
      </div>
    </div>
  );
}
