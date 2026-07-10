import type { PlayerRole } from "@/domain/models";
import { ROLE_OPTIONS, ROLE_PRIORITY_OPTIONS } from "@/features/management/managementConfig";
import type { RoleChoice } from "@/features/management/managementTypes";

interface RolePriorityEditorProps {
  value: RoleChoice[];
  onChange: (roles: RoleChoice[]) => void;
  disabled?: boolean;
  idPrefix: string;
}

function priorityFor(value: RoleChoice[], role: PlayerRole): string {
  return String(value.find((choice) => choice.role === role)?.priority ?? 0);
}

export function RolePriorityEditor({ value, onChange, disabled = false, idPrefix }: RolePriorityEditorProps) {
  const changeRole = (role: PlayerRole, priorityValue: string) => {
    const remaining = value.filter((choice) => choice.role !== role);
    const priority = Number(priorityValue);
    onChange(priority === 0 ? remaining : [...remaining, { role, priority: priority as 1 | 2 | 3 }]);
  };

  return (
    <fieldset disabled={disabled} style={{ margin: 0, padding: 0, border: 0 }}>
      <legend className="label">Posities</legend>
      <p className="muted" style={{ margin: "-2px 0 10px", fontSize: "0.8rem" }}>
        Meerdere posities mogen dezelfde prioriteit hebben.
      </p>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 10 }}>
        {ROLE_OPTIONS.map((option) => {
          const id = `${idPrefix}-${option.value}`;
          return (
            <label key={option.value} htmlFor={id}>
              <span className="label" style={{ marginBottom: 5 }}>{option.value} · {option.label}</span>
              <select
                id={id}
                className="select"
                value={priorityFor(value, option.value)}
                onChange={(event) => changeRole(option.value, event.target.value)}
              >
                {ROLE_PRIORITY_OPTIONS.map((priority) => (
                  <option key={priority.value} value={priority.value}>{priority.label}</option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
