import { Clock3, MapPin, Trophy } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import type { AssociationMatchView } from "@/features/association/association-data";
import { hasMatchScore } from "@/features/association/association-data";
import { formatTime } from "@/lib/dates";

interface AssociationMatchCardProps {
  view: AssociationMatchView;
  focusTeamId?: string;
}

export function AssociationMatchCard({ view, focusTeamId }: AssociationMatchCardProps) {
  const { match, teamLinks } = view;
  const link = teamLinks.find((item) => item.teamId === focusTeamId) ?? teamLinks[0];
  const played = hasMatchScore(match);
  const isInternalMatch = teamLinks.some((item) => item.side === "home") && teamLinks.some((item) => item.side === "away");
  const ownScore = link.side === "home" ? match.home_score : match.away_score;
  const opponentScore = link.side === "home" ? match.away_score : match.home_score;
  const result = !played || (isInternalMatch && !focusTeamId) ? null : ownScore > opponentScore ? "win" : ownScore < opponentScore ? "loss" : "draw";
  const resultLabel = isInternalMatch && !focusTeamId
    ? "Onderling"
    : result === "win"
      ? "Gewonnen"
      : result === "loss"
        ? "Verloren"
        : result === "draw"
          ? "Gelijk"
          : "Gepland";

  return (
    <article className="glass-card association-match-card">
      <div className="association-match-card__meta">
        <span><Clock3 size={15} aria-hidden="true" /> {formatTime(match.match_time)}</span>
        {match.location ? <span title={match.location}><MapPin size={15} aria-hidden="true" /> {match.location}</span> : null}
      </div>

      <div className="association-match-card__teams" aria-label={`${match.home_team} tegen ${match.away_team}`}>
        <span title={match.home_team}>{match.home_team}</span>
        <strong className="mono">{played ? match.home_score : "–"}</strong>
        <span title={match.away_team}>{match.away_team}</span>
        <strong className="mono">{played ? match.away_score : "–"}</strong>
      </div>

      <div className="association-match-card__footer">
        <div className="association-match-card__badges" aria-label="Hou Stand-teams in deze wedstrijd">
          {teamLinks.map((teamLink) => (
            <span className="association-team-chip" key={teamLink.teamId}>
              <span>{teamLink.teamName}</span>
              <span aria-label={teamLink.side === "home" ? "thuis" : "uit"}>{teamLink.side === "home" ? "T" : "U"}</span>
            </span>
          ))}
        </div>
        <Badge tone={result ?? "default"}>
          {result === "win" ? <Trophy size={12} aria-hidden="true" /> : null}
          {resultLabel}
        </Badge>
      </div>
    </article>
  );
}
