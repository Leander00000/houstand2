import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Plus, Save, Trash2, WandSparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  canPlayRole,
  generateAutomaticLineups,
  getPositionRoles,
  validateLineupSet,
} from "@/features/match-detail/logic";
import type { EditableLineupSet, MatchPlayer, PlayingSystem, PresenceByPlayer } from "@/features/match-detail/types";
import { matchDetailKeys } from "@/features/match-detail/useMatchDetailData";
import { requireSupabase } from "@/lib/supabase";

const roleLabels = {
  S: "Setter",
  M: "Midden",
  B: "Buiten",
  D: "Diagonaal",
  L: "Libero",
} as const;

interface LineupEditorProps {
  matchId: string;
  teamId: string;
  players: MatchPlayer[];
  presence: PresenceByPlayer;
  initialSets: EditableLineupSet[];
  defaultSystem: PlayingSystem;
  defaultHasLibero: boolean;
  minFemale: number;
  readOnly: boolean;
  onLineupsChange?: (sets: EditableLineupSet[]) => void;
}

type SaveState = "saved" | "dirty" | "saving" | "error";

function roleTier(player: MatchPlayer, role: keyof typeof roleLabels) {
  const priority = player.roles.find((option) => option.role === role)?.priority;
  if (priority === 1) return "primary";
  if (priority === 2) return "backup";
  return "other";
}

export function LineupEditor({
  matchId,
  teamId,
  players,
  presence,
  initialSets,
  defaultSystem,
  defaultHasLibero,
  minFemale,
  readOnly,
  onLineupsChange,
}: LineupEditorProps) {
  const [sets, setSets] = useState(initialSets);
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const timerRef = useRef<number | null>(null);
  const queuedRef = useRef<EditableLineupSet[] | null>(null);
  const savingRef = useRef(false);
  const mountedRef = useRef(false);
  const readOnlyRef = useRef(readOnly);
  const drainQueueRef = useRef<() => Promise<void>>(async () => undefined);
  const queryClient = useQueryClient();
  const presentPlayers = players.filter((player) => presence[player.id] === "present");

  const { mutateAsync: saveLineups } = useMutation({
    mutationFn: async (snapshot: EditableLineupSet[]) => {
      const client = requireSupabase();
      for (let setNumber = 1; setNumber <= 5; setNumber += 1) {
        const set = snapshot[setNumber - 1];
        const lineup = set?.positions.flatMap((position) => position.playerId ? [{
          position_index: position.positionIndex,
          player_id: position.playerId,
          role: position.role,
        }] : []) ?? [];
        const { error } = await client.rpc("save_match_lineup", {
          target_match_id: matchId,
          target_team_id: teamId,
          target_set_number: setNumber,
          lineup,
        });
        if (error) throw error;
      }

      if (snapshot.length > 0) {
        const { error } = await client.from("match_set_config").upsert(
          snapshot.map((set, index) => ({
            match_id: matchId,
            team_id: teamId,
            set_number: index + 1,
            playing_system: set.playingSystem,
            has_libero: set.hasLibero,
          })),
          { onConflict: "match_id,team_id,set_number" },
        );
        if (error) throw error;
      }
      const { error: deleteError } = await client.from("match_set_config")
        .delete()
        .eq("match_id", matchId)
        .eq("team_id", teamId)
        .gt("set_number", snapshot.length);
      if (deleteError) throw deleteError;
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: matchDetailKeys.lineups(matchId, teamId) }),
        queryClient.invalidateQueries({ queryKey: matchDetailKeys.configs(matchId, teamId) }),
      ]);
    },
  });

  const drainQueue = useCallback(async () => {
    if (savingRef.current || readOnlyRef.current) return;
    savingRef.current = true;
    if (mountedRef.current) setSaveState("saving");
    while (queuedRef.current && !readOnlyRef.current) {
      const snapshot = queuedRef.current;
      queuedRef.current = null;
      try {
        await saveLineups(snapshot);
      } catch {
        if (!queuedRef.current) queuedRef.current = snapshot;
        if (mountedRef.current) {
          setSaveState("error");
          toast.error("Opstellingen opslaan is mislukt.");
        }
        break;
      }
    }
    savingRef.current = false;
    if (mountedRef.current && !queuedRef.current) setSaveState("saved");
  }, [saveLineups]);

  useEffect(() => {
    drainQueueRef.current = drainQueue;
  }, [drainQueue]);

  const scheduleSave = (snapshot: EditableLineupSet[]) => {
    if (readOnlyRef.current) return;
    queuedRef.current = snapshot;
    setSaveState("dirty");
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      void drainQueueRef.current();
    }, 700);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = null;
      if (readOnlyRef.current) {
        queuedRef.current = null;
        return;
      }
      // Navigation can happen inside the debounce window; start the queued write
      // before this editor is discarded. An in-flight drain will pick up the latest snapshot.
      void drainQueueRef.current();
    };
  }, []);

  useLayoutEffect(() => {
    readOnlyRef.current = readOnly;
    if (!readOnly) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    queuedRef.current = null;
  }, [readOnly]);

  const updateSets = (next: EditableLineupSet[]) => {
    const normalized = next.map((set, index) => ({ ...set, setNumber: index + 1 }));
    setSets(normalized);
    onLineupsChange?.(normalized);
    scheduleSave(normalized);
  };

  const updatePosition = (setIndex: number, positionIndex: number, playerId: string | null) => {
    updateSets(sets.map((set, index) => index !== setIndex ? set : {
      ...set,
      positions: set.positions.map((position) => position.positionIndex === positionIndex ? { ...position, playerId } : position),
    }));
  };

  const reshapeSet = (setIndex: number, playingSystem: PlayingSystem, hasLibero: boolean) => {
    updateSets(sets.map((set, index) => {
      if (index !== setIndex) return set;
      const positions = getPositionRoles(playingSystem, hasLibero).map((role, positionIndex) => {
        const previous = set.positions.find((position) => position.positionIndex === positionIndex);
        return { positionIndex, role, playerId: previous?.role === role ? previous.playerId : null };
      });
      return { ...set, playingSystem, hasLibero, positions };
    }));
  };

  const autoGenerate = () => {
    const result = generateAutomaticLineups(
      presentPlayers,
      sets.map(({ setNumber, playingSystem, hasLibero }) => ({ setNumber, playingSystem, hasLibero })),
      minFemale,
    );
    if (result.error) {
      toast.error(result.error);
      return;
    }
    updateSets(result.sets);
    toast.success("Opstellingen automatisch gegenereerd.");
  };

  const addSet = () => {
    if (sets.length >= 5) return;
    updateSets([...sets, {
      setNumber: sets.length + 1,
      playingSystem: defaultSystem,
      hasLibero: defaultHasLibero,
      positions: getPositionRoles(defaultSystem, defaultHasLibero).map((role, positionIndex) => ({ positionIndex, role, playerId: null })),
    }]);
  };

  const saveNow = () => {
    if (readOnlyRef.current) return;
    queuedRef.current = sets;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    void drainQueueRef.current();
  };

  const validations = sets.map((set) => validateLineupSet(set, players, minFemale));

  return (
    <Card className="match-lineup-editor">
      <div className="match-lineup-heading">
        <div>
          <div className="match-lineup-title-row"><h2>Opstellingen</h2><span className={`match-save-state is-${saveState}`}>{readOnly ? "Alleen-lezen" : saveState === "saving" ? "Opslaan…" : saveState === "dirty" ? "Nog niet opgeslagen" : saveState === "error" ? "Opslaan mislukt" : "Opgeslagen"}</span></div>
          <p>{presentPlayers.length} spelers aanwezig · wijzigingen worden automatisch opgeslagen</p>
        </div>
        <div className="match-lineup-actions">
          <Button variant="secondary" size="small" disabled={readOnly || presentPlayers.length < 6 || sets.length === 0} onClick={autoGenerate}><WandSparkles size={16} aria-hidden="true" /> Auto-genereer</Button>
          <Button variant="secondary" size="small" disabled={readOnly || sets.length >= 5} onClick={addSet}><Plus size={16} aria-hidden="true" /> Set toevoegen</Button>
          <Button variant="secondary" size="small" disabled={readOnly || saveState === "saving"} onClick={saveNow}><Save size={16} aria-hidden="true" /> Nu opslaan</Button>
        </div>
      </div>

      {sets.length === 0 ? <p className="match-lineup-empty">Nog geen sets. Voeg een set toe om handmatig te beginnen.</p> : (
        <div className="match-lineup-grid">
          {sets.map((set, setIndex) => {
            const usedPlayers = new Set(set.positions.flatMap((position) => position.playerId ? [position.playerId] : []));
            const validation = validations[setIndex];
            return (
              <section className="match-lineup-set" key={set.setNumber}>
                <header>
                  <h3>Set {set.setNumber}</h3>
                  <Button variant="ghost" size="icon" aria-label={`Set ${set.setNumber} verwijderen`} disabled={readOnly} onClick={() => updateSets(sets.filter((_, index) => index !== setIndex))}><Trash2 size={16} aria-hidden="true" /></Button>
                </header>

                <div className="match-lineup-config">
                  <label>
                    <span>Speelsysteem</span>
                    <select className="select" value={set.playingSystem} disabled={readOnly} onChange={(event) => reshapeSet(setIndex, event.target.value as PlayingSystem, set.hasLibero)}>
                      <option value="2S">2 setters</option>
                      <option value="SD">Setter + diagonaal</option>
                    </select>
                  </label>
                  <label className="match-libero-toggle">
                    <input type="checkbox" checked={set.hasLibero} disabled={readOnly} onChange={(event) => reshapeSet(setIndex, set.playingSystem, event.target.checked)} />
                    <span>Met libero</span>
                  </label>
                  {set.playingSystem !== defaultSystem || set.hasLibero !== defaultHasLibero ? <span className="match-lineup-override">Afwijkend</span> : null}
                </div>

                <div className="match-court" aria-label={`Opstelling set ${set.setNumber}`}>
                  {set.positions.slice(0, 6).map((position) => (
                    <label className={`match-court-position role-${position.role}`} key={position.positionIndex}>
                      <span>{position.role} · {roleLabels[position.role]}</span>
                      <select
                        value={position.playerId ?? ""}
                        disabled={readOnly}
                        aria-label={`${roleLabels[position.role]} in set ${set.setNumber}`}
                        onChange={(event) => updatePosition(setIndex, position.positionIndex, event.target.value || null)}
                      >
                        <option value="">— Leeg —</option>
                        {presentPlayers.map((player) => <option key={player.id} value={player.id} disabled={usedPlayers.has(player.id) && position.playerId !== player.id}>{canPlayRole(player, position.role) ? "" : "⚠ "}#{player.shirtNumber} {player.name}</option>)}
                      </select>
                    </label>
                  ))}
                </div>

                {set.positions.slice(6).map((position) => (
                  <label className={`match-court-position match-court-extra role-${position.role}`} key={position.positionIndex}>
                    <span>{position.role} · {roleLabels[position.role]}</span>
                    <select value={position.playerId ?? ""} disabled={readOnly} aria-label={`${roleLabels[position.role]} in set ${set.setNumber}`} onChange={(event) => updatePosition(setIndex, position.positionIndex, event.target.value || null)}>
                      <option value="">— Leeg —</option>
                      {presentPlayers.map((player) => <option key={player.id} value={player.id} disabled={usedPlayers.has(player.id) && position.playerId !== player.id}>{canPlayRole(player, position.role) ? "" : "⚠ "}#{player.shirtNumber} {player.name}</option>)}
                    </select>
                  </label>
                ))}

                <div className="match-lineup-validation" aria-live="polite">
                  {!validation.complete ? <p className="muted">Nog {set.positions.filter((position) => !position.playerId).length} positie(s) leeg.</p> : null}
                  {validation.errors.map((error) => <p className="is-error" key={error}><AlertTriangle size={14} aria-hidden="true" /> {error}</p>)}
                  {validation.warnings.map((warning) => <p className="is-warning" key={warning}><AlertTriangle size={14} aria-hidden="true" /> {warning}</p>)}
                  {validation.complete && validation.valid && validation.warnings.length === 0 ? <p className="is-valid"><CheckCircle2 size={14} aria-hidden="true" /> Geldige opstelling</p> : null}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {sets.length > 0 ? (
        <section className="match-playtime">
          <h3>Speeltijd overzicht</h3>
          <div className="match-playtime-grid">
            {presentPlayers.map((player) => {
              const appearances = sets.flatMap((set) => {
                const position = set.positions.find((candidate) => candidate.playerId === player.id);
                return position ? [{ setNumber: set.setNumber, role: position.role }] : [];
              });
              return (
                <div key={player.id}>
                  <span>{player.name}</span>
                  <span className="match-playtime-sets">
                    {appearances.length > 0 ? appearances.map((appearance) => <i className={`tier-${roleTier(player, appearance.role)}`} title={`Set ${appearance.setNumber}: ${roleLabels[appearance.role]}`} key={appearance.setNumber}>{appearance.setNumber}</i>) : <i>–</i>}
                    <strong>{appearances.length}/{sets.length}</strong>
                  </span>
                </div>
              );
            })}
          </div>
          <p className="match-playtime-legend"><span className="tier-primary" /> Vaste positie <span className="tier-backup" /> Reservepositie <span className="tier-other" /> Andere positie</p>
        </section>
      ) : null}
    </Card>
  );
}
