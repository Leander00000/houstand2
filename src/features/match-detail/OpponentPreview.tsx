import { ArrowRight, TrendingUp } from "lucide-react";
import { Link } from "react-router-dom";
import { Card, CardHeader } from "@/components/ui/Card";
import type { Match } from "@/domain/models";
import { computeOpponentPreview } from "@/features/match-detail/logic";
import type { TeamMatchNote } from "@/features/match-detail/types";
import { formatShortDate } from "@/lib/dates";

interface OpponentPreviewProps {
  teamId: string;
  ownTeamName: string;
  opponent: string;
  match: Match;
  poolMatches: Match[];
  notes: TeamMatchNote[];
}

function opponentResult(match: Match, opponent: string) {
  const home = match.home_team === opponent;
  const own = home ? match.home_score : match.away_score;
  const other = home ? match.away_score : match.home_score;
  return { own, other, tone: own > other ? "win" : own < other ? "loss" : "draw" } as const;
}

export function OpponentPreview({ teamId, ownTeamName, opponent, match, poolMatches, notes }: OpponentPreviewProps) {
  const preview = computeOpponentPreview(poolMatches, match, ownTeamName, opponent);
  const visiblePerSet = preview.perSet.filter((set) => set.won + set.lost > 0);

  return (
    <Card className="match-opponent-card">
      <CardHeader
        description="Vorm en onderlinge wedstrijden vóór deze speeldatum."
        action={<Link className="match-opponent-link" to={`/team/${teamId}/tegenstanders?opponent=${encodeURIComponent(opponent)}`}>Volledige analyse <ArrowRight size={16} aria-hidden="true" /></Link>}
      >
        Tegenstander: {opponent}
      </CardHeader>

      <div className="match-opponent-metrics">
        <div><small>Gespeeld</small><strong>{preview.played}</strong></div>
        <div><small>W–V–G</small><strong>{preview.wins}–{preview.losses}–{preview.draws}</strong></div>
        <div><small>Sets voor–tegen</small><strong>{preview.setsFor}–{preview.setsAgainst}</strong></div>
        <div><small>Positie</small><strong>{preview.position ? `${preview.position}/${preview.teamCount}` : "–"}</strong></div>
      </div>

      {preview.played === 0 ? <p className="muted">Nog geen eerdere resultaten van deze tegenstander.</p> : (
        <>
          <div className="match-opponent-summary">
            <TrendingUp size={17} aria-hidden="true" />
            <ul>{preview.summary.map((item) => <li key={item}>{item}</li>)}</ul>
          </div>

          {visiblePerSet.length > 0 ? (
            <div className="match-opponent-sets">
              <h3>Prestatie per set</h3>
              {visiblePerSet.map((set) => {
                const total = set.won + set.lost;
                const percentage = total > 0 ? Math.round((set.won / total) * 100) : 0;
                return (
                  <div className="match-opponent-set-row" key={set.setNumber}>
                    <span>Set {set.setNumber}</span>
                    <div aria-label={`${set.won} gewonnen, ${set.lost} verloren`}><i style={{ width: `${percentage}%` }} /></div>
                    <span>{set.won}–{set.lost}</span>
                  </div>
                );
              })}
            </div>
          ) : null}

          <div className="match-opponent-columns">
            <section>
              <h3>Laatste wedstrijden</h3>
              {preview.recent.length === 0 ? <p className="muted">Nog geen uitslagen.</p> : preview.recent.map((priorMatch) => {
                const result = opponentResult(priorMatch, opponent);
                const otherTeam = priorMatch.home_team === opponent ? priorMatch.away_team : priorMatch.home_team;
                return (
                  <div className="match-opponent-result" key={priorMatch.id}>
                    <span className={`result-${result.tone}`}>{result.own}–{result.other}</span>
                    <span>{priorMatch.home_team === opponent ? "vs" : "@"} {otherTeam}</span>
                    <small>{formatShortDate(priorMatch.match_date)}</small>
                  </div>
                );
              })}
            </section>

            <section>
              <h3>Onderling</h3>
              {preview.headToHead.length === 0 ? <p className="muted">Nog geen eerdere ontmoeting.</p> : preview.headToHead.map((priorMatch) => {
                const home = priorMatch.home_team === ownTeamName;
                const own = home ? priorMatch.home_score : priorMatch.away_score;
                const other = home ? priorMatch.away_score : priorMatch.home_score;
                const note = notes.find((row) => row.match_id === priorMatch.id)?.notes;
                return (
                  <div className="match-head-to-head" key={priorMatch.id}>
                    <div><span>{formatShortDate(priorMatch.match_date)} · {home ? "Thuis" : "Uit"}</span><strong className={own > other ? "result-win" : own < other ? "result-loss" : "result-draw"}>{own}–{other}</strong></div>
                    {note ? <p>{note}</p> : null}
                  </div>
                );
              })}
            </section>
          </div>
        </>
      )}
    </Card>
  );
}
