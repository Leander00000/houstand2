import { Badge } from "@/components/ui/Badge";
import type { Match } from "@/domain/models";
import { formatShortDate, formatTime } from "@/lib/dates";
import { resultForTeam } from "@/lib/matches";

interface MatchScoreProps {
  match: Match;
  teamName?: string;
  showDate?: boolean;
}

export function MatchScore({ match, teamName, showDate = true }: MatchScoreProps) {
  const result = teamName ? resultForTeam(match, teamName) : null;
  return (
    <div className="match-score-row">
      {showDate ? (
        <div className="match-score-date">
          <strong>{formatShortDate(match.match_date)}</strong>
          <span>{formatTime(match.match_time)}</span>
        </div>
      ) : null}
      <div className="match-score-teams">
        <span>{match.home_team}</span>
        <span>{match.away_team}</span>
      </div>
      <strong className="score">{match.home_score}–{match.away_score}</strong>
      {result ? <Badge tone={result}>{result === "win" ? "W" : result === "loss" ? "V" : "G"}</Badge> : null}
    </div>
  );
}
