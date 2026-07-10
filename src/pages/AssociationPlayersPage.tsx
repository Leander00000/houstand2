import { useMemo, useState } from "react";
import { RotateCcw, Search } from "lucide-react";
import { MetricCard } from "@/components/MetricCard";
import { PublicPage } from "@/components/PublicPage";
import { Button } from "@/components/ui/Button";
import { PageState } from "@/components/ui/PageState";
import { useMemberships } from "@/data/queries";
import type { PlayerRole } from "@/domain/models";
import {
  buildAssociationPlayers,
  filterAssociationPlayers,
  naturalCompare,
  ROLE_LABELS,
} from "@/features/association/association-data";
import "@/features/association/association.css";
import { AssociationPlayerTable } from "@/features/association/AssociationPlayerTable";
import { useSeason } from "@/hooks/useSeason";
import { isSupabaseConfigured } from "@/lib/supabase";

type GenderFilter = "all" | "M" | "V" | "X";

export function AssociationPlayersPage() {
  const { selectedSeasonId } = useSeason();
  const membershipsQuery = useMemberships(null, selectedSeasonId);
  const [search, setSearch] = useState("");
  const [teamId, setTeamId] = useState("all");
  const [role, setRole] = useState<"all" | PlayerRole>("all");
  const [gender, setGender] = useState<GenderFilter>("all");

  const players = useMemo(() => buildAssociationPlayers(membershipsQuery.data ?? []), [membershipsQuery.data]);
  const teamOptions = useMemo(() => {
    const teams = new Map<string, string>();
    for (const player of players) {
      for (const team of player.teams) teams.set(team.teamId, team.teamName);
    }
    return [...teams.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((left, right) => naturalCompare(left.name, right.name));
  }, [players]);
  const effectiveTeamId = teamId === "all" || teamOptions.some((team) => team.id === teamId) ? teamId : "all";
  const visible = useMemo(() => filterAssociationPlayers(players, {
    search,
    teamId: effectiveTeamId,
    role,
    gender,
  }), [effectiveTeamId, gender, players, role, search]);
  const totals = useMemo(() => ({
    all: players.length,
    men: players.filter((player) => player.gender === "M").length,
    women: players.filter((player) => player.gender === "V").length,
    multiTeam: players.filter((player) => player.teams.length > 1).length,
  }), [players]);

  const resetFilters = () => {
    setSearch("");
    setTeamId("all");
    setRole("all");
    setGender("all");
  };
  const hasFilters = Boolean(search || effectiveTeamId !== "all" || role !== "all" || gender !== "all");

  if (!isSupabaseConfigured) return <PublicPage title="Spelers vereniging"><PageState type="config" /></PublicPage>;
  if (membershipsQuery.isLoading) return <PublicPage title="Spelers vereniging"><PageState type="loading" /></PublicPage>;
  if (membershipsQuery.error) return <PublicPage title="Spelers vereniging"><PageState type="error">De spelers konden niet worden geladen.</PageState></PublicPage>;

  return (
    <PublicPage title="Spelers vereniging" description="Alle actieve spelers, posities, teams en rugnummers in het gekozen seizoen.">
      <div className="metric-grid association-player-summary">
        <MetricCard label="Totaal" value={totals.all} />
        <MetricCard label="Mannen" value={totals.men} />
        <MetricCard label="Vrouwen" value={totals.women} />
        <MetricCard label="Multi-team" value={totals.multiTeam} />
      </div>

      <div className="association-toolbar">
        <div className="association-toolbar__field">
          <label htmlFor="association-player-search">Zoeken</label>
          <div className="search-field">
            <Search size={18} aria-hidden="true" />
            <input
              id="association-player-search"
              className="input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Naam, team, positie of rugnummer…"
            />
          </div>
        </div>
        <div className="association-toolbar__field">
          <label htmlFor="association-player-team">Team</label>
          <select id="association-player-team" className="select" value={effectiveTeamId} onChange={(event) => setTeamId(event.target.value)}>
            <option value="all">Alle teams</option>
            {teamOptions.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </div>
        <div className="association-toolbar__field">
          <label htmlFor="association-player-role">Positie</label>
          <select id="association-player-role" className="select" value={role} onChange={(event) => setRole(event.target.value as "all" | PlayerRole)}>
            <option value="all">Alle posities</option>
            {(Object.entries(ROLE_LABELS) as [PlayerRole, string][]).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="association-toolbar__field">
          <label htmlFor="association-player-gender">Geslacht</label>
          <select id="association-player-gender" className="select" value={gender} onChange={(event) => setGender(event.target.value as GenderFilter)}>
            <option value="all">Iedereen</option>
            <option value="M">Mannen</option>
            <option value="V">Vrouwen</option>
            <option value="X">X / anders</option>
          </select>
        </div>
      </div>

      <div className="association-filter-summary" aria-live="polite">
        <span>{visible.length} van {players.length} speler{players.length === 1 ? "" : "s"}</span>
        {hasFilters ? <Button size="small" variant="ghost" onClick={resetFilters}><RotateCcw size={15} aria-hidden="true" /> Filters wissen</Button> : null}
      </div>

      {visible.length === 0 ? <PageState type="empty">Geen spelers gevonden voor deze selectie.</PageState> : <AssociationPlayerTable players={visible} />}
    </PublicPage>
  );
}
