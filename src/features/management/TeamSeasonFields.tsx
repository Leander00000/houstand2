import { PLAYING_SYSTEM_OPTIONS, SET_COUNT_OPTIONS } from "@/features/management/managementConfig";
import type { Competition } from "@/domain/models";

export interface TeamSettingsDraft {
  competitionId: string;
  nevoboTeamName: string;
  setCount: string;
  minFemale: string;
  playingSystem: "2S" | "SD";
  hasLibero: boolean;
  syncEnabled: boolean;
}

interface TeamSeasonFieldsProps {
  idPrefix: string;
  value: TeamSettingsDraft;
  onChange: (value: TeamSettingsDraft) => void;
  competitions: Competition[];
  disabled?: boolean;
}

export function TeamSeasonFields({ idPrefix, value, onChange, competitions, disabled = false }: TeamSeasonFieldsProps) {
  return (
    <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))" }}>
      <label htmlFor={`${idPrefix}-competition`}>
        <span className="label">Competitie</span>
        <select id={`${idPrefix}-competition`} className="select" disabled={disabled} value={value.competitionId} onChange={(event) => onChange({ ...value, competitionId: event.target.value })}>
          <option value="">Nog niet gekoppeld</option>
          {competitions.map((competition) => <option key={competition.id} value={competition.id}>{competition.name}</option>)}
        </select>
      </label>
      <label htmlFor={`${idPrefix}-nevobo-name`}>
        <span className="label">Officiële teamnaam</span>
        <input id={`${idPrefix}-nevobo-name`} className="input" disabled={disabled} value={value.nevoboTeamName} onChange={(event) => onChange({ ...value, nevoboTeamName: event.target.value })} placeholder="Naam binnen de competitie" />
      </label>
      <label htmlFor={`${idPrefix}-set-count`}>
        <span className="label">Aantal sets</span>
        <select id={`${idPrefix}-set-count`} className="select" disabled={disabled} value={value.setCount} onChange={(event) => onChange({ ...value, setCount: event.target.value })}>
          {SET_COUNT_OPTIONS.map((count) => <option key={count} value={count}>{count}</option>)}
        </select>
      </label>
      <label htmlFor={`${idPrefix}-min-female`}>
        <span className="label">Minimaal aantal vrouwen</span>
        <select id={`${idPrefix}-min-female`} className="select" disabled={disabled} value={value.minFemale} onChange={(event) => onChange({ ...value, minFemale: event.target.value })}>
          {[0, 1, 2, 3, 4, 5, 6].map((count) => <option key={count} value={count}>{count}</option>)}
        </select>
      </label>
      <label htmlFor={`${idPrefix}-playing-system`}>
        <span className="label">Speelsysteem</span>
        <select id={`${idPrefix}-playing-system`} className="select" disabled={disabled} value={value.playingSystem} onChange={(event) => onChange({ ...value, playingSystem: event.target.value as TeamSettingsDraft["playingSystem"] })}>
          {PLAYING_SYSTEM_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <label style={{ display: "flex", minHeight: 44, alignItems: "center", gap: 10, alignSelf: "end" }}>
        <input type="checkbox" checked={value.hasLibero} disabled={disabled} onChange={(event) => onChange({ ...value, hasLibero: event.target.checked })} />
        <span>Met libero</span>
      </label>
      <label style={{ display: "flex", minHeight: 44, alignItems: "center", gap: 10, alignSelf: "end" }}>
        <input type="checkbox" checked={value.syncEnabled} disabled={disabled} onChange={(event) => onChange({ ...value, syncEnabled: event.target.checked })} />
        <span>Automatisch synchroniseren</span>
      </label>
    </div>
  );
}
