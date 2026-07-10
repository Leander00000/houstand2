import type { FormEvent } from "react";
import { Save, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { RolePriorityEditor } from "@/features/management/RolePriorityEditor";
import type { RoleChoice } from "@/features/management/managementTypes";

export interface PlayerFormValue {
  firstName: string;
  lastName: string;
  gender: "M" | "V" | "X";
  shirtNumber: string;
  joinedOn: string;
  leftOn: string;
  roles: RoleChoice[];
}

interface PlayerFormProps {
  value: PlayerFormValue;
  onChange: (value: PlayerFormValue) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  submitLabel: string;
  busy?: boolean;
  disabled?: boolean;
  idPrefix: string;
  showLeftDate?: boolean;
}

export function PlayerForm({
  value,
  onChange,
  onSubmit,
  onCancel,
  submitLabel,
  busy = false,
  disabled = false,
  idPrefix,
  showLeftDate = false,
}: PlayerFormProps) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    onSubmit();
  };

  return (
    <form onSubmit={submit} className="section-stack">
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))" }}>
        <label htmlFor={`${idPrefix}-first-name`}>
          <span className="label">Voornaam</span>
          <input
            id={`${idPrefix}-first-name`}
            className="input"
            autoComplete="off"
            required
            disabled={disabled}
            value={value.firstName}
            onChange={(event) => onChange({ ...value, firstName: event.target.value })}
          />
        </label>
        <label htmlFor={`${idPrefix}-last-name`}>
          <span className="label">Achternaam</span>
          <input
            id={`${idPrefix}-last-name`}
            className="input"
            autoComplete="off"
            disabled={disabled}
            value={value.lastName}
            onChange={(event) => onChange({ ...value, lastName: event.target.value })}
          />
        </label>
        <label htmlFor={`${idPrefix}-shirt-number`}>
          <span className="label">Shirtnummer</span>
          <input
            id={`${idPrefix}-shirt-number`}
            className="input mono"
            type="number"
            inputMode="numeric"
            required
            disabled={disabled}
            value={value.shirtNumber}
            onChange={(event) => onChange({ ...value, shirtNumber: event.target.value })}
          />
        </label>
        <label htmlFor={`${idPrefix}-gender`}>
          <span className="label">Geslacht</span>
          <select
            id={`${idPrefix}-gender`}
            className="select"
            disabled={disabled}
            value={value.gender}
            onChange={(event) => onChange({ ...value, gender: event.target.value as PlayerFormValue["gender"] })}
          >
            <option value="M">Man</option>
            <option value="V">Vrouw</option>
            <option value="X">Anders / niet opgegeven</option>
          </select>
        </label>
        <label htmlFor={`${idPrefix}-joined-on`}>
          <span className="label">Vanaf</span>
          <input
            id={`${idPrefix}-joined-on`}
            className="input"
            type="date"
            required
            disabled={disabled}
            value={value.joinedOn}
            onChange={(event) => onChange({ ...value, joinedOn: event.target.value })}
          />
        </label>
        {showLeftDate ? (
          <label htmlFor={`${idPrefix}-left-on`}>
            <span className="label">Tot en met</span>
            <input
              id={`${idPrefix}-left-on`}
              className="input"
              type="date"
              disabled={disabled}
              value={value.leftOn}
              onChange={(event) => onChange({ ...value, leftOn: event.target.value })}
            />
          </label>
        ) : null}
      </div>

      <RolePriorityEditor
        idPrefix={`${idPrefix}-role`}
        value={value.roles}
        onChange={(roles) => onChange({ ...value, roles })}
        disabled={disabled}
      />

      <div className="filter-row" style={{ marginBottom: 0 }}>
        <Button type="submit" disabled={disabled || busy}>
          <Save size={17} aria-hidden="true" />
          {busy ? "Opslaan…" : submitLabel}
        </Button>
        {onCancel ? (
          <Button type="button" variant="ghost" disabled={busy} onClick={onCancel}>
            <X size={17} aria-hidden="true" /> Annuleren
          </Button>
        ) : null}
      </div>
    </form>
  );
}
