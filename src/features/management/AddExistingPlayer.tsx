import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArchiveRestore } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/Button";
import { queryKeys } from "@/data/queries";
import type { Player } from "@/domain/models";
import { managementKeys, useHistoricalTeamPlayers } from "@/features/management/managementQueries";
import { todayInAmsterdam } from "@/lib/dates";
import { requireSupabase } from "@/lib/supabase";

interface AddExistingPlayerProps {
  teamId: string;
  seasonId: string;
  disabled?: boolean;
}

function playerName(player: Player): string {
  return [player.first_name, player.last_name].filter(Boolean).join(" ");
}

function previousShirtNumber(player: Player): number | null {
  const memberships = [...(player.player_season_memberships ?? [])].sort((left, right) => right.joined_on.localeCompare(left.joined_on));
  return memberships[0]?.shirt_number ?? null;
}

export function AddExistingPlayer({ teamId, seasonId, disabled = false }: AddExistingPlayerProps) {
  const query = useHistoricalTeamPlayers(teamId, seasonId);
  const queryClient = useQueryClient();
  const [playerId, setPlayerId] = useState("");
  const [shirtNumber, setShirtNumber] = useState("");
  const [joinedOn, setJoinedOn] = useState(todayInAmsterdam);
  const available = (query.data ?? []).filter((player) => !(player.player_season_memberships ?? []).some((membership) => membership.team_id === teamId && membership.season_id === seasonId));

  const add = useMutation({
    mutationFn: async () => {
      const number = Number(shirtNumber);
      if (!playerId) throw new Error("Kies een speler.");
      if (!Number.isInteger(number)) throw new Error("Vul een geldig heel shirtnummer in.");
      const { error } = await requireSupabase().from("player_season_memberships").insert({
        player_id: playerId,
        team_id: teamId,
        season_id: seasonId,
        shirt_number: number,
        status: "active",
        joined_on: joinedOn,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Bestaande speler aan dit seizoen toegevoegd.");
      setPlayerId("");
      setShirtNumber("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: managementKeys.historicalPlayers(teamId, seasonId) }),
        queryClient.invalidateQueries({ queryKey: managementKeys.memberships(teamId, seasonId) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.memberships(teamId, seasonId) }),
      ]);
    },
  });

  const choosePlayer = (id: string) => {
    setPlayerId(id);
    const player = available.find((item) => item.id === id);
    const number = player ? previousShirtNumber(player) : null;
    setShirtNumber(number === null ? "" : String(number));
  };

  if (query.isLoading || available.length === 0) return null;

  return (
    <div style={{ marginTop: 20, paddingTop: 18, borderTop: "1px solid var(--border)" }}>
      <h3 style={{ margin: "0 0 4px", fontSize: "0.95rem" }}>Bestaande speler terughalen</h3>
      <p className="muted" style={{ margin: "0 0 12px", fontSize: "0.84rem" }}>Kies iemand die eerder voor dit team stond ingeschreven. Het laatst gebruikte shirtnummer wordt alvast ingevuld.</p>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", alignItems: "end" }}>
        <label htmlFor="existing-player">
          <span className="label">Speler</span>
          <select id="existing-player" className="select" disabled={disabled || add.isPending} value={playerId} onChange={(event) => choosePlayer(event.target.value)}>
            <option value="">Kies een speler</option>
            {available.map((player) => <option key={player.id} value={player.id}>{playerName(player)}</option>)}
          </select>
        </label>
        <label htmlFor="existing-player-number">
          <span className="label">Shirtnummer</span>
          <input id="existing-player-number" className="input mono" type="number" inputMode="numeric" disabled={disabled || add.isPending} value={shirtNumber} onChange={(event) => setShirtNumber(event.target.value)} />
        </label>
        <label htmlFor="existing-player-joined">
          <span className="label">Vanaf</span>
          <input id="existing-player-joined" className="input" type="date" disabled={disabled || add.isPending} value={joinedOn} onChange={(event) => setJoinedOn(event.target.value)} />
        </label>
        <Button disabled={disabled || add.isPending || !playerId || !shirtNumber || !joinedOn} onClick={() => add.mutate()}>
          <ArchiveRestore size={17} aria-hidden="true" /> {add.isPending ? "Toevoegen…" : "Aan seizoen toevoegen"}
        </Button>
      </div>
    </div>
  );
}
