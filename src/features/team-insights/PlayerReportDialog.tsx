import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { PlayerSeasonMetrics } from "@/features/team-insights/playerMetrics";
import { formatShortDate } from "@/lib/dates";

interface PlayerReportDialogProps {
  metrics: PlayerSeasonMetrics;
  onClose: () => void;
}

const roleLabels: Record<string, string> = {
  S: "Spelverdeler",
  M: "Midden",
  B: "Buiten",
  D: "Diagonaal",
  L: "Libero",
};

export function PlayerReportDialog({ metrics, onClose }: PlayerReportDialogProps) {
  const { membership } = metrics;
  const player = membership.players;
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;

      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )];
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      previouslyFocused?.focus();
    };
  }, [onClose]);

  return (
    <div className="report-dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section ref={dialogRef} className="report-dialog card" role="dialog" aria-modal="true" aria-labelledby="player-report-title" tabIndex={-1}>
        <header className="report-dialog__header">
          <div className="report-dialog__number">#{membership.shirt_number}</div>
          <div>
            <h2 id="player-report-title">{player?.first_name} {player?.last_name}</h2>
            <p className="muted">
              {[...(player?.player_roles ?? [])].sort((a, b) => a.priority - b.priority).map((role) => roleLabels[role.role] ?? role.role).join(" · ") || "Geen positie ingesteld"}
            </p>
          </div>
          <Button ref={closeButtonRef} variant="ghost" size="icon" aria-label="Rapportkaart sluiten" onClick={onClose}><X size={20} /></Button>
        </header>

        <div className="report-stat-grid">
          <div><span>Aanwezig</span><strong>{metrics.attendancePercentage}%</strong><small>{metrics.presentMatches}/{metrics.eligibleMatches} geschikte duels</small></div>
          <div><span>Sets</span><strong>{metrics.setsPlayed}</strong><small>{metrics.matchesPlayed} wedstrijden</small></div>
          <div><span>Gemiddeld</span><strong>{metrics.averageSets}</strong><small>sets per inzet</small></div>
        </div>

        <section className="report-section">
          <h3>Rolverdeling</h3>
          {metrics.roleUsage.length ? (
            <div className="role-usage-list">
              {metrics.roleUsage.map((usage) => (
                <div key={usage.role}>
                  <span>{roleLabels[usage.role] ?? usage.role}</span>
                  <span className="role-usage-bar"><i style={{ width: `${usage.percentage}%` }} /></span>
                  <strong>{usage.percentage}%</strong>
                </div>
              ))}
            </div>
          ) : <p className="muted">Nog geen opstellingsdata.</p>}
        </section>

        <section className="report-section">
          <h3>Laatste wedstrijden</h3>
          {metrics.recent.length ? (
            <div className="recent-player-matches">
              {metrics.recent.map((match) => (
                <div key={match.matchId}>
                  <span>{formatShortDate(match.matchDate)}</span>
                  <strong>{match.played ? "Gespeeld" : match.presence === "present" ? "Aanwezig" : match.presence === "absent" ? "Afwezig" : "Niet ingevuld"}</strong>
                </div>
              ))}
            </div>
          ) : <p className="muted">Nog geen geschikte gespeelde wedstrijden.</p>}
          <p className="report-note">Het aanwezigheidspercentage telt alleen wedstrijden mee waarop deze speler volgens de lidmaatschapsdatums inzetbaar was. {metrics.respondedMatches}/{metrics.eligibleMatches} statussen zijn ingevuld.</p>
        </section>
      </section>
    </div>
  );
}
