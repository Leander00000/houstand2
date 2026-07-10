import { useEffect, useState, type FormEvent } from "react";
import { Activity, ArrowLeft, LockKeyhole } from "lucide-react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/Button";
import { PageState } from "@/components/ui/PageState";
import { useTeam } from "@/data/queries";
import { useAuth } from "@/hooks/useAuth";
import { useSeason } from "@/hooks/useSeason";
import { getTeamLoginDestination } from "@/lib/teamNavigation";

export function TeamLoginPage() {
  const { teamId = "" } = useParams<{ teamId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const { selectedSeasonId, isLoading: seasonLoading, error: seasonError } = useSeason();
  const teamQuery = useTeam(teamId, selectedSeasonId);
  const { role, teamId: unlockedTeamId, verifyTeam } = useAuth();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const destination = getTeamLoginDestination(teamId, location.state);

  useEffect(() => {
    if (role === "admin" || (role === "team" && unlockedTeamId === teamId)) {
      navigate(destination, { replace: true });
    }
  }, [destination, navigate, role, teamId, unlockedTeamId]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await verifyTeam(teamId, code.trim());
      navigate(destination, { replace: true });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Inloggen mislukt.");
    } finally {
      setSubmitting(false);
    }
  };

  if (seasonLoading || teamQuery.isLoading) return <PageState type="loading" />;
  if (seasonError) return <PageState type="error">De seizoenen konden niet worden geladen.</PageState>;
  if (teamQuery.isError || !teamQuery.data) return <PageState type="error">Dit team is niet in het gekozen seizoen beschikbaar.</PageState>;

  return (
    <main className="auth-page">
      <section className="glass-card auth-card">
        <header className="auth-heading">
          <span className="brand-mark" aria-hidden="true"><Activity size={26} /></span>
          <h1>{teamQuery.data?.name ?? "Team"}</h1>
          <p>Voer de teamcode in om toegang te krijgen</p>
        </header>
        <form onSubmit={submit}>
          <div className="form-field">
            <label className="label" htmlFor="team-code">Teamcode</label>
            <div className="search-field" style={{ width: "100%" }}>
              <LockKeyhole size={17} aria-hidden="true" />
              <input id="team-code" className="input mono" type="password" autoComplete="current-password" autoFocus value={code} onChange={(event) => setCode(event.target.value)} required />
            </div>
            {error ? <p className="form-error" role="alert">{error}</p> : null}
          </div>
          <Button type="submit" style={{ width: "100%", marginTop: 18 }} disabled={submitting || !code.trim()}>
            {submitting ? "Controleren…" : "Toegang krijgen"}
          </Button>
        </form>
        <Link className="button button--ghost" style={{ width: "100%", marginTop: 12 }} to="/"><ArrowLeft size={16} /> Ander team kiezen</Link>
      </section>
    </main>
  );
}
