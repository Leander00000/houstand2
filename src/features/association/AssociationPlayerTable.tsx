import { Badge } from "@/components/ui/Badge";
import type { AssociationPlayerView } from "@/features/association/association-data";
import { ROLE_LABELS } from "@/features/association/association-data";

interface AssociationPlayerTableProps {
  players: AssociationPlayerView[];
}

export function AssociationPlayerTable({ players }: AssociationPlayerTableProps) {
  return (
    <div className="table-shell association-player-table">
      <table className="table">
        <thead>
          <tr>
            <th>Speler</th>
            <th>Geslacht</th>
            <th>Primaire posities</th>
            <th>Ook speelbaar</th>
            <th>Team(s) &amp; rugnummer</th>
          </tr>
        </thead>
        <tbody>
          {players.map((player) => (
            <tr key={player.playerId}>
              <td><strong>{player.fullName}</strong></td>
              <td><Badge>{player.gender}</Badge></td>
              <td>
                <div className="association-badge-list">
                  {player.primaryRoles.length
                    ? player.primaryRoles.map((role) => <Badge key={role} tone="active">{ROLE_LABELS[role]}</Badge>)
                    : <span className="muted">–</span>}
                </div>
              </td>
              <td>
                <div className="association-badge-list">
                  {player.playableRoles.length
                    ? player.playableRoles.map((role) => <Badge key={role}>{ROLE_LABELS[role]}</Badge>)
                    : <span className="muted">–</span>}
                </div>
              </td>
              <td>
                <div className="association-badge-list">
                  {player.teams.map((team) => (
                    <span className="association-team-number" key={team.membershipId}>
                      <Badge>{team.teamName}</Badge>
                      <Badge className="mono">#{team.shirtNumber}</Badge>
                    </span>
                  ))}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
