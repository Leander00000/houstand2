import { CalendarDays, ChevronLeft, ChevronRight, Clock3, MapPin, Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import type { Match } from "@/domain/models";
import { isHomeMatch } from "@/features/match-detail/logic";
import { formatTime } from "@/lib/dates";

interface MatchHeaderProps {
  match: Match;
  ownTeamName: string;
  matchNumber: number;
  teamId: string;
  previousMatchId?: string;
  nextMatchId?: string;
}

function fullDate(value: string): string {
  return new Intl.DateTimeFormat("nl-NL", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Amsterdam",
  }).format(new Date(`${value}T12:00:00+02:00`));
}

export function MatchHeader({ match, ownTeamName, matchNumber, teamId, previousMatchId, nextMatchId }: MatchHeaderProps) {
  const home = isHomeMatch(match, ownTeamName);
  const played = match.home_score > 0 || match.away_score > 0;
  const ownScore = home ? match.home_score : match.away_score;
  const opponentScore = home ? match.away_score : match.home_score;
  const resultTone = !played ? "unplayed" : ownScore > opponentScore ? "win" : ownScore < opponentScore ? "loss" : "draw";
  const sets = [...(match.match_sets ?? [])].sort((left, right) => left.set_number - right.set_number);

  return (
    <div className="match-detail-stack">
      <nav className="match-detail-nav" aria-label="Navigeren tussen wedstrijden">
        <Link className="button button--ghost match-detail-back" to={`/team/${teamId}/wedstrijden`}>
          <ChevronLeft size={18} aria-hidden="true" /> Wedstrijden
        </Link>
        <div className="match-detail-nav__sequence">
          {previousMatchId ? (
            <Link className="button button--secondary button--icon" aria-label="Vorige wedstrijd" to={`/team/${teamId}/wedstrijden/${previousMatchId}`}>
              <ChevronLeft size={18} aria-hidden="true" />
            </Link>
          ) : <span className="button button--secondary button--icon is-disabled" aria-hidden="true"><ChevronLeft size={18} /></span>}
          <span className="match-detail-number">#{matchNumber}</span>
          {nextMatchId ? (
            <Link className="button button--secondary button--icon" aria-label="Volgende wedstrijd" to={`/team/${teamId}/wedstrijden/${nextMatchId}`}>
              <ChevronRight size={18} aria-hidden="true" />
            </Link>
          ) : <span className="button button--secondary button--icon is-disabled" aria-hidden="true"><ChevronRight size={18} /></span>}
        </div>
      </nav>

      <Card className="match-detail-header">
        <div className="match-detail-meta">
          <span><CalendarDays size={16} aria-hidden="true" /> {fullDate(match.match_date)}</span>
          <span><Clock3 size={16} aria-hidden="true" /> {formatTime(match.match_time)}</span>
          <Badge>{home ? "Thuis" : "Uit"}</Badge>
        </div>
        {match.location ? <p className="match-detail-location"><MapPin size={16} aria-hidden="true" /> {match.location}</p> : null}

        <div className="match-detail-scoreboard">
          <strong className={home ? "is-own-team" : undefined}>{match.home_team}</strong>
          <span className={`match-detail-score match-detail-score--${resultTone}`}>{match.home_score}–{match.away_score}</span>
          <strong className={!home ? "is-own-team" : undefined}>{match.away_team}</strong>
        </div>

        {played && ownScore > opponentScore ? (
          <p className="match-detail-winner"><Trophy size={18} aria-hidden="true" /> Gewonnen!</p>
        ) : null}

        {sets.length > 0 ? (
          <div className="match-detail-sets" aria-label="Setscores">
            {sets.map((set) => {
              const ownPoints = home ? set.home_points : set.away_points;
              const opponentPoints = home ? set.away_points : set.home_points;
              return (
                <div className={ownPoints > opponentPoints ? "is-won" : "is-lost"} key={set.id}>
                  <small>Set {set.set_number}</small>
                  <strong>{set.home_points}–{set.away_points}</strong>
                </div>
              );
            })}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
