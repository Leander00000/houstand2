import { useMemo, useState } from "react";
import { RotateCcw, Search } from "lucide-react";
import { PublicPage } from "@/components/PublicPage";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { PageState } from "@/components/ui/PageState";
import { useMatches, useTeams } from "@/data/queries";
import type { AssociationMatchSide, AssociationMatchStatus } from "@/features/association/association-data";
import {
  buildAssociationMatchViews,
  filterAssociationMatches,
  naturalCompare,
} from "@/features/association/association-data";
import "@/features/association/association.css";
import { AssociationMatchCard } from "@/features/association/AssociationMatchCard";
import { useSeason } from "@/hooks/useSeason";
import { formatMatchDate, todayInAmsterdam } from "@/lib/dates";
import { isSupabaseConfigured } from "@/lib/supabase";

export function AssociationMatchesPage() {
  const { selectedSeasonId } = useSeason();
  const matchesQuery = useMatches(selectedSeasonId);
  const teamsQuery = useTeams(selectedSeasonId);
  const [status, setStatus] = useState<AssociationMatchStatus>("upcoming");
  const [search, setSearch] = useState("");
  const [teamId, setTeamId] = useState("all");
  const [side, setSide] = useState<AssociationMatchSide>("all");
  const [location, setLocation] = useState("all");
  const today = todayInAmsterdam();

  const views = useMemo(
    () => buildAssociationMatchViews(matchesQuery.data ?? [], teamsQuery.data ?? []),
    [matchesQuery.data, teamsQuery.data],
  );
  const teamOptions = useMemo(() => {
    const availableIds = new Set(views.flatMap((view) => view.teamLinks.map((link) => link.teamId)));
    return (teamsQuery.data ?? [])
      .filter((team) => availableIds.has(team.id))
      .sort((left, right) => naturalCompare(left.name, right.name));
  }, [teamsQuery.data, views]);
  const locationOptions = useMemo(() => [...new Set(views
    .map((view) => view.match.location?.trim())
    .filter((value): value is string => Boolean(value)))]
    .sort(naturalCompare), [views]);
  const effectiveTeamId = teamId === "all" || teamOptions.some((team) => team.id === teamId) ? teamId : "all";
  const effectiveLocation = location === "all" || locationOptions.includes(location) ? location : "all";

  const visible = useMemo(() => {
    const filtered = filterAssociationMatches(views, {
      status,
      search,
      teamId: effectiveTeamId,
      side,
      location: effectiveLocation,
      today,
    });
    return [...filtered].sort((left, right) => {
      const order = left.match.match_date.localeCompare(right.match.match_date)
        || (left.match.match_time ?? "").localeCompare(right.match.match_time ?? "");
      return status === "played" ? -order : order;
    });
  }, [effectiveLocation, effectiveTeamId, search, side, status, today, views]);

  const grouped = useMemo(() => {
    const groups = new Map<string, typeof visible>();
    for (const view of visible) {
      const current = groups.get(view.match.match_date) ?? [];
      current.push(view);
      groups.set(view.match.match_date, current);
    }
    return [...groups.entries()];
  }, [visible]);

  const resetFilters = () => {
    setSearch("");
    setTeamId("all");
    setSide("all");
    setLocation("all");
  };
  const hasExtraFilters = Boolean(search || effectiveTeamId !== "all" || side !== "all" || effectiveLocation !== "all");

  if (!isSupabaseConfigured) return <PublicPage title="Wedstrijden vereniging"><PageState type="config" /></PublicPage>;
  if (matchesQuery.isLoading || teamsQuery.isLoading) return <PublicPage title="Wedstrijden vereniging"><PageState type="loading" /></PublicPage>;
  if (matchesQuery.error || teamsQuery.error) return <PublicPage title="Wedstrijden vereniging"><PageState type="error">De wedstrijden konden niet worden geladen.</PageState></PublicPage>;

  return (
    <PublicPage title="Wedstrijden vereniging" description="Programma en uitslagen van alle Hou Stand-teams per speeldag.">
      <div className="filter-row association-filter-buttons" role="group" aria-label="Filter wedstrijdstatus">
        <Button variant={status === "upcoming" ? "primary" : "secondary"} size="small" onClick={() => setStatus("upcoming")}>Aankomend</Button>
        <Button variant={status === "played" ? "primary" : "secondary"} size="small" onClick={() => setStatus("played")}>Gespeeld</Button>
        <Button variant={status === "all" ? "primary" : "secondary"} size="small" onClick={() => setStatus("all")}>Alles</Button>
      </div>

      <div className="association-toolbar">
        <div className="association-toolbar__field">
          <label htmlFor="association-match-search">Zoeken</label>
          <div className="search-field">
            <Search size={18} aria-hidden="true" />
            <input
              id="association-match-search"
              className="input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Team, tegenstander, locatie of score…"
            />
          </div>
        </div>
        <div className="association-toolbar__field">
          <label htmlFor="association-match-team">Team</label>
          <select id="association-match-team" className="select" value={effectiveTeamId} onChange={(event) => setTeamId(event.target.value)}>
            <option value="all">Alle teams</option>
            {teamOptions.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
          </select>
        </div>
        <div className="association-toolbar__field">
          <label htmlFor="association-match-side">Thuis / uit</label>
          <select id="association-match-side" className="select" value={side} onChange={(event) => setSide(event.target.value as AssociationMatchSide)}>
            <option value="all">Thuis en uit</option>
            <option value="home">Alleen thuis</option>
            <option value="away">Alleen uit</option>
          </select>
        </div>
        <div className="association-toolbar__field">
          <label htmlFor="association-match-location">Locatie</label>
          <select id="association-match-location" className="select" value={effectiveLocation} onChange={(event) => setLocation(event.target.value)}>
            <option value="all">Alle locaties</option>
            {locationOptions.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </div>
      </div>

      <div className="association-filter-summary" aria-live="polite">
        <span>{visible.length} wedstrijd{visible.length === 1 ? "" : "en"} gevonden</span>
        {hasExtraFilters ? <Button size="small" variant="ghost" onClick={resetFilters}><RotateCcw size={15} aria-hidden="true" /> Filters wissen</Button> : null}
      </div>

      {visible.length === 0 ? <PageState type="empty">Geen wedstrijden gevonden voor deze selectie.</PageState> : (
        grouped.map(([date, dayMatches]) => (
          <section className="day-group" key={date}>
            <header className="association-day-heading">
              <h2>{formatMatchDate(date)} {date === today ? <Badge tone="active">Vandaag</Badge> : null}</h2>
              <span>{dayMatches.length} wedstrijd{dayMatches.length === 1 ? "" : "en"}</span>
            </header>
            <div className="match-list">
              {dayMatches.map((view) => <AssociationMatchCard key={view.match.id} view={view} focusTeamId={effectiveTeamId === "all" ? undefined : effectiveTeamId} />)}
            </div>
          </section>
        ))
      )}
    </PublicPage>
  );
}
