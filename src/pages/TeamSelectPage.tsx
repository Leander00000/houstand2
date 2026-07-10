import { useState } from "react";
import { Activity, BarChart3, CalendarDays, Search, Shield, Users } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { SeasonTabs } from "@/components/SeasonTabs";
import { PageState } from "@/components/ui/PageState";
import { useTeams } from "@/data/queries";
import { groupAssociationTeams } from "@/features/association/association-data";
import "@/features/association/association.css";
import { AssociationTeamGroup } from "@/features/association/AssociationTeamGroup";
import { useSeason } from "@/hooks/useSeason";
import { isSupabaseConfigured } from "@/lib/supabase";

export function TeamSelectPage() {
  const navigate = useNavigate();
  const { selectedSeasonId } = useSeason();
  const teamsQuery = useTeams(selectedSeasonId);
  const [search, setSearch] = useState("");
  const groups = groupAssociationTeams(teamsQuery.data ?? [], search);

  return (
    <main className="page page--public">
      <div className="container">
        <nav className="public-topbar" aria-label="Openbare pagina's">
          <Link className="button button--ghost button--icon" to="/wedstrijden" aria-label="Verenigingswedstrijden" title="Verenigingswedstrijden"><CalendarDays size={18} /></Link>
          <Link className="button button--ghost button--icon" to="/spelers" aria-label="Verenigingsspelers" title="Verenigingsspelers"><Users size={18} /></Link>
          <Link className="button button--ghost button--icon" to="/stats" aria-label="Verenigingsstatistieken" title="Verenigingsstatistieken"><BarChart3 size={18} /></Link>
          <Link className="button button--ghost button--icon" to="/admin/login" aria-label="Admin" title="Admin"><Shield size={18} /></Link>
        </nav>

        <header className="hero">
          <div className="hero-mark" aria-hidden="true"><Activity size={38} /></div>
          <h1>Hou Stand</h1>
          <p>Kies je team</p>
        </header>

        <SeasonTabs />

        {!isSupabaseConfigured ? <PageState type="config" /> : null}
        {isSupabaseConfigured && teamsQuery.isLoading ? <PageState type="loading" /> : null}
        {teamsQuery.error ? <PageState type="error">De teams konden niet worden geladen.</PageState> : null}

        {teamsQuery.data ? (
          <>
            {teamsQuery.data.length > 3 ? (
              <div className="search-field" style={{ margin: "0 auto 28px" }}>
                <Search size={18} aria-hidden="true" />
                <label className="sr-only" htmlFor="team-search">Zoek een team of poule</label>
                <input
                  id="team-search"
                  className="input"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Zoek een team of poule…"
                />
              </div>
            ) : null}

            {groups.total === 0 ? (
              <PageState type="empty">{search ? "Geen team gevonden." : "In dit seizoen zijn nog geen teams ingesteld."}</PageState>
            ) : (
              <div className="team-groups">
                <AssociationTeamGroup title="Competitie" groups={groups.competition} onSelect={(id) => navigate(`/team/${id}`)} />
                <AssociationTeamGroup title="Recreanten" groups={groups.recreation} onSelect={(id) => navigate(`/team/${id}`)} />
              </div>
            )}
          </>
        ) : null}

        <footer className="footer">© 2026 Leander de Stigter — Volleybal Team Dashboard &amp; Analytics</footer>
      </div>
    </main>
  );
}
