import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link2, RefreshCw, Save, Search } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { queryKeys } from "@/data/queries";
import type { Competition, Team, TeamSeasonSettings } from "@/domain/models";
import { PLAYING_SYSTEM_OPTIONS, SET_COUNT_OPTIONS } from "@/features/management/managementConfig";
import { managementKeys } from "@/features/management/managementQueries";
import { requireSupabase } from "@/lib/supabase";

interface TeamSettingsFormProps {
  team: Team;
  settings: TeamSeasonSettings | null;
  competitions: Competition[];
  seasonId: string;
  readOnly: boolean;
}

interface SettingsDraft {
  competitionId: string;
  sourceUrl: string;
  nevoboTeamName: string;
  setCount: string;
  minFemale: string;
  playingSystem: "2S" | "SD";
  hasLibero: boolean;
  syncEnabled: boolean;
}

function initialDraft(settings: TeamSeasonSettings | null, competitions: Competition[]): SettingsDraft {
  const competition = competitions.find((item) => item.id === settings?.competition_id);
  return {
    competitionId: settings?.competition_id ?? "",
    sourceUrl: competition?.source_url ?? "",
    nevoboTeamName: settings?.nevobo_team_name ?? "",
    setCount: String(settings?.set_count ?? competition?.set_count ?? 4),
    minFemale: String(settings?.min_female ?? 3),
    playingSystem: settings?.playing_system ?? "2S",
    hasLibero: settings?.has_libero ?? false,
    syncEnabled: settings?.sync_enabled ?? true,
  };
}

function discoveredTeamNames(data: unknown): string[] {
  if (!data || typeof data !== "object") return [];
  const candidate = (data as { teams?: unknown }).teams;
  return Array.isArray(candidate) ? candidate.filter((name): name is string => typeof name === "string") : [];
}

export function TeamSettingsForm({ team, settings, competitions, seasonId, readOnly }: TeamSettingsFormProps) {
  const [draft, setDraft] = useState<SettingsDraft>(() => initialDraft(settings, competitions));
  const [discoveredTeams, setDiscoveredTeams] = useState<string[]>([]);
  const queryClient = useQueryClient();

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: managementKeys.settings(team.id, seasonId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.team(team.id, seasonId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.teamMatches(team.id, seasonId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.matches(seasonId) }),
      queryClient.invalidateQueries({ queryKey: managementKeys.monitoring }),
    ]);
  };

  const save = useMutation({
    mutationFn: async () => {
      const payload = {
        team_id: team.id,
        season_id: seasonId,
        competition_id: draft.competitionId || null,
        nevobo_team_name: draft.nevoboTeamName.trim() || null,
        set_count: Number(draft.setCount),
        min_female: Number(draft.minFemale),
        playing_system: draft.playingSystem,
        has_libero: draft.hasLibero,
        sync_enabled: draft.syncEnabled,
      };
      const { error } = await requireSupabase()
        .from("team_season_settings")
        .upsert(payload, { onConflict: "team_id,season_id" });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Teaminstellingen opgeslagen.");
      await invalidate();
    },
  });

  const discover = useMutation({
    mutationFn: async () => {
      if (!draft.sourceUrl.trim()) throw new Error("Vul eerst de competitielink in.");
      const { data, error } = await requireSupabase().functions.invoke("nevobo-sync", {
        body: {
          action: "discover",
          mode: "discover",
          discoverTeams: true,
          teamId: team.id,
          seasonId,
          competitionId: draft.competitionId || undefined,
          sourceUrl: draft.sourceUrl.trim(),
          pouleUrl: draft.sourceUrl.trim(),
        },
      });
      if (error) throw error;
      const names = discoveredTeamNames(data);
      if (names.length === 0) throw new Error("Er zijn geen teams in deze competitie gevonden.");
      return names;
    },
    onSuccess: (names) => {
      setDiscoveredTeams(names);
      toast.success(`${names.length} teams gevonden.`);
    },
  });

  const sync = useMutation({
    mutationFn: async () => {
      if (!draft.sourceUrl.trim() && !draft.competitionId) throw new Error("Kies een competitie of vul de competitielink in.");
      if (!draft.nevoboTeamName.trim()) throw new Error("Kies eerst de NeVoBo-teamnaam.");
      const client = requireSupabase();
      if (!settings) {
        const { error: settingsError } = await client.from("team_season_settings").upsert({
          team_id: team.id,
          season_id: seasonId,
          competition_id: draft.competitionId || null,
          nevobo_team_name: null,
          set_count: Number(draft.setCount),
          min_female: Number(draft.minFemale),
          playing_system: draft.playingSystem,
          has_libero: draft.hasLibero,
          sync_enabled: false,
        }, { onConflict: "team_id,season_id" });
        if (settingsError) throw settingsError;
      }
      const { data, error } = await client.functions.invoke("nevobo-sync", {
        body: {
          action: "sync",
          mode: "team",
          teamId: team.id,
          seasonId,
          competitionId: draft.competitionId || undefined,
          nevoboTeamName: draft.nevoboTeamName.trim(),
          setCount: Number(draft.setCount),
          sourceUrl: draft.sourceUrl.trim() || undefined,
          pouleUrl: draft.sourceUrl.trim() || undefined,
        },
      });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error ?? "Synchroniseren mislukt.");
      if (typeof data?.matchCount === "number") return data.matchCount;
      if (typeof data?.matches === "number") return data.matches;
      if (Array.isArray(data?.matches)) return data.matches.length;
      return null;
    },
    onSuccess: async (matchCount) => {
      toast.success(matchCount === null ? "Programma en uitslagen gesynchroniseerd." : `${matchCount} wedstrijden gesynchroniseerd.`);
      await invalidate();
    },
  });

  const selectCompetition = (competitionId: string) => {
    const competition = competitions.find((item) => item.id === competitionId);
    setDraft((current) => ({
      ...current,
      competitionId,
      sourceUrl: competition?.source_url ?? current.sourceUrl,
      setCount: String(competition?.set_count ?? current.setCount),
    }));
    setDiscoveredTeams([]);
  };

  return (
    <div className="section-stack">
      <Card>
        <CardHeader description={`Instellingen voor ${team.name} in het gekozen seizoen.`}>
          Team- en competitie-instellingen
        </CardHeader>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
          <label htmlFor="team-competition">
            <span className="label">Competitie</span>
            <select id="team-competition" className="select" value={draft.competitionId} disabled={readOnly} onChange={(event) => selectCompetition(event.target.value)}>
              <option value="">Nog niet gekoppeld</option>
              {competitions.map((competition) => <option key={competition.id} value={competition.id}>{competition.name}</option>)}
            </select>
          </label>
          <label htmlFor="team-set-count">
            <span className="label">Aantal sets</span>
            <select id="team-set-count" className="select" value={draft.setCount} disabled={readOnly} onChange={(event) => setDraft({ ...draft, setCount: event.target.value })}>
              {SET_COUNT_OPTIONS.map((count) => <option key={count} value={count}>{count}</option>)}
            </select>
          </label>
          <label htmlFor="team-min-female">
            <span className="label">Minimaal aantal vrouwen</span>
            <select id="team-min-female" className="select" value={draft.minFemale} disabled={readOnly} onChange={(event) => setDraft({ ...draft, minFemale: event.target.value })}>
              {[0, 1, 2, 3, 4, 5, 6].map((count) => <option key={count} value={count}>{count}</option>)}
            </select>
          </label>
          <label htmlFor="team-playing-system">
            <span className="label">Standaard speelsysteem</span>
            <select id="team-playing-system" className="select" value={draft.playingSystem} disabled={readOnly} onChange={(event) => setDraft({ ...draft, playingSystem: event.target.value as SettingsDraft["playingSystem"] })}>
              {PLAYING_SYSTEM_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", minHeight: 44, alignItems: "center", gap: 10, alignSelf: "end" }}>
            <input type="checkbox" checked={draft.hasLibero} disabled={readOnly} onChange={(event) => setDraft({ ...draft, hasLibero: event.target.checked })} />
            <span>Standaard met libero</span>
          </label>
          <label style={{ display: "flex", minHeight: 44, alignItems: "center", gap: 10, alignSelf: "end" }}>
            <input type="checkbox" checked={draft.syncEnabled} disabled={readOnly} onChange={(event) => setDraft({ ...draft, syncEnabled: event.target.checked })} />
            <span>Automatisch synchroniseren</span>
          </label>
        </div>
        <div className="filter-row" style={{ margin: "18px 0 0" }}>
          <Button disabled={readOnly || save.isPending} onClick={() => save.mutate()}>
            <Save size={17} aria-hidden="true" /> {save.isPending ? "Opslaan…" : "Instellingen opslaan"}
          </Button>
          {settings ? <Badge tone="active">Gekoppeld aan seizoen</Badge> : <Badge tone="planning">Nog niet opgeslagen</Badge>}
        </div>
      </Card>

      <Card>
        <CardHeader description="Zoek de officiële teamnaam op en haal daarna programma en resultaten op.">
          NeVoBo-koppeling en synchronisatie
        </CardHeader>
        <label htmlFor="nevobo-source-url">
          <span className="label">Competitielink</span>
          <input
            id="nevobo-source-url"
            className="input"
            type="url"
            inputMode="url"
            disabled={readOnly}
            value={draft.sourceUrl}
            onChange={(event) => {
              setDraft({ ...draft, sourceUrl: event.target.value });
              setDiscoveredTeams([]);
            }}
            placeholder="https://www.volleybal.nl/competitie/poule/…"
          />
        </label>
        <div className="filter-row" style={{ margin: "12px 0" }}>
          <Button variant="secondary" disabled={readOnly || discover.isPending || !draft.sourceUrl.trim()} onClick={() => discover.mutate()}>
            <Search size={17} aria-hidden="true" /> {discover.isPending ? "Teams zoeken…" : "Teams ophalen"}
          </Button>
        </div>
        <label htmlFor="nevobo-team-name">
          <span className="label">Officiële teamnaam</span>
          {discoveredTeams.length > 0 ? (
            <select id="nevobo-team-name" className="select" disabled={readOnly} value={draft.nevoboTeamName} onChange={(event) => setDraft({ ...draft, nevoboTeamName: event.target.value })}>
              <option value="">Kies je team</option>
              {discoveredTeams.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          ) : (
            <input id="nevobo-team-name" className="input" disabled={readOnly} value={draft.nevoboTeamName} onChange={(event) => setDraft({ ...draft, nevoboTeamName: event.target.value })} placeholder="Officiële naam uit de poule" />
          )}
        </label>
        <div className="filter-row" style={{ margin: "14px 0 0" }}>
          <Button disabled={readOnly || sync.isPending || !draft.nevoboTeamName.trim()} onClick={() => sync.mutate()}>
            <RefreshCw size={17} aria-hidden="true" /> {sync.isPending ? "Synchroniseren…" : "Programma en uitslagen synchroniseren"}
          </Button>
          {draft.nevoboTeamName ? <Badge tone="active"><Link2 size={13} aria-hidden="true" /> {draft.nevoboTeamName}</Badge> : null}
        </div>
      </Card>
    </div>
  );
}
