import type { Team } from "@/domain/models";
import type { GenderGroup } from "@/features/association/association-data";
import { settingFor } from "@/features/association/association-data";

interface AssociationTeamGroupProps {
  title: string;
  groups: Record<GenderGroup, Team[]>;
  onSelect: (teamId: string) => void;
}

const GENDERS: GenderGroup[] = ["Dames", "Heren", "Gemengd"];

export function AssociationTeamGroup({ title, groups, onSelect }: AssociationTeamGroupProps) {
  const count = GENDERS.reduce((total, gender) => total + groups[gender].length, 0);
  if (!count) return null;

  return (
    <section className="team-group">
      <h2>{title}</h2>
      {GENDERS.map((gender) => {
        const teams = groups[gender];
        if (!teams.length) return null;
        return (
          <div className="team-subgroup" key={gender}>
            <h3>{gender}</h3>
            <div className="team-grid">
              {teams.map((team) => (
                <button key={team.id} type="button" className="glass-card team-card" onClick={() => onSelect(team.id)}>
                  <strong>{team.name}</strong>
                  <span>{settingFor(team)?.competitions?.name ?? "Poule nog niet ingesteld"}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </section>
  );
}
