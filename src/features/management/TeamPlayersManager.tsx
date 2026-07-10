import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArchiveRestore, Edit3, Plus, UserMinus } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardHeader } from "@/components/ui/Card";
import { PageState } from "@/components/ui/PageState";
import { queryKeys } from "@/data/queries";
import type { PlayerRoleRecord } from "@/domain/models";
import { AddExistingPlayer } from "@/features/management/AddExistingPlayer";
import { ManagementMessage } from "@/features/management/ManagementMessage";
import { PlayerForm, type PlayerFormValue } from "@/features/management/PlayerForm";
import { managementKeys, useManagedMemberships } from "@/features/management/managementQueries";
import type { ManagedMembership, RoleChoice } from "@/features/management/managementTypes";
import { todayInAmsterdam } from "@/lib/dates";
import { requireSupabase } from "@/lib/supabase";

interface TeamPlayersManagerProps {
  teamId: string;
  seasonId: string | null;
  readOnly: boolean;
}

const emptyPlayer = (): PlayerFormValue => ({
  firstName: "",
  lastName: "",
  gender: "M",
  shirtNumber: "",
  joinedOn: todayInAmsterdam(),
  leftOn: "",
  roles: [],
});

function roleChoices(roles: PlayerRoleRecord[] | undefined): RoleChoice[] {
  return (roles ?? []).map((role) => ({
    role: role.role,
    priority: Math.min(3, Math.max(1, role.priority)) as 1 | 2 | 3,
  }));
}

function fullName(membership: ManagedMembership): string {
  return [membership.players.first_name, membership.players.last_name].filter(Boolean).join(" ");
}

function validateDraft(value: PlayerFormValue): { shirtNumber: number } {
  const shirtNumber = Number(value.shirtNumber);
  if (!value.firstName.trim()) throw new Error("Vul een voornaam in.");
  if (!Number.isInteger(shirtNumber)) throw new Error("Vul een geldig heel shirtnummer in.");
  if (!value.joinedOn) throw new Error("Vul de startdatum in.");
  if (value.leftOn && value.leftOn < value.joinedOn) throw new Error("De einddatum kan niet voor de startdatum liggen.");
  if (!value.roles.some((role) => role.priority === 1)) throw new Error("Kies minimaal één hoofdrol.");
  return { shirtNumber };
}

async function saveRoles(playerId: string, roles: RoleChoice[], currentRoles: PlayerRoleRecord[] = []) {
  const client = requireSupabase();
  if (roles.length > 0) {
    const { error } = await client.from("player_roles").upsert(
      roles.map((role) => ({ player_id: playerId, role: role.role, priority: role.priority })),
      { onConflict: "player_id,role" },
    );
    if (error) throw error;
  }

  const selected = new Set(roles.map((role) => role.role));
  for (const role of currentRoles) {
    if (selected.has(role.role)) continue;
    const { error } = await client.from("player_roles").delete().eq("id", role.id);
    if (error) throw error;
  }
}

export function TeamPlayersManager({ teamId, seasonId, readOnly }: TeamPlayersManagerProps) {
  const membershipsQuery = useManagedMemberships(teamId, seasonId);
  const queryClient = useQueryClient();
  const [newPlayer, setNewPlayer] = useState<PlayerFormValue>(emptyPlayer);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingPlayer, setEditingPlayer] = useState<PlayerFormValue>(emptyPlayer);

  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: managementKeys.memberships(teamId, seasonId) }),
      queryClient.invalidateQueries({ queryKey: queryKeys.memberships(teamId, seasonId) }),
      queryClient.invalidateQueries({ queryKey: ["players"] }),
    ]);
  };

  const createPlayer = useMutation({
    mutationFn: async () => {
      if (!seasonId) throw new Error("Kies eerst een seizoen.");
      const { shirtNumber } = validateDraft(newPlayer);
      const client = requireSupabase();
      const { data: playerId, error: playerError } = await client.rpc("create_team_player", {
        target_team_id: teamId,
        target_season_id: seasonId,
        target_first_name: newPlayer.firstName.trim(),
        target_last_name: newPlayer.lastName.trim(),
        target_gender: newPlayer.gender,
        target_shirt_number: shirtNumber,
        target_roles: newPlayer.roles,
        target_joined_on: newPlayer.joinedOn,
      });
      if (playerError) throw playerError;
      if (!playerId) throw new Error("De nieuwe speler kon niet worden bevestigd.");
    },
    onSuccess: async () => {
      toast.success("Speler toegevoegd.");
      setNewPlayer(emptyPlayer());
      await refresh();
    },
  });

  const updatePlayer = useMutation({
    mutationFn: async () => {
      if (!editingId) return;
      const membership = membershipsQuery.data?.find((row) => row.id === editingId);
      if (!membership) throw new Error("De speler kon niet meer worden gevonden.");
      const { shirtNumber } = validateDraft(editingPlayer);
      const client = requireSupabase();
      const { error: playerError } = await client
        .from("players")
        .update({
          first_name: editingPlayer.firstName.trim(),
          last_name: editingPlayer.lastName.trim() || null,
          gender: editingPlayer.gender,
        })
        .eq("id", membership.player_id);
      if (playerError) throw playerError;

      const { error: membershipError } = await client
        .from("player_season_memberships")
        .update({
          shirt_number: shirtNumber,
          joined_on: editingPlayer.joinedOn,
          left_on: editingPlayer.leftOn || null,
        })
        .eq("id", membership.id);
      if (membershipError) throw membershipError;
      await saveRoles(membership.player_id, editingPlayer.roles, membership.players.player_roles);
    },
    onSuccess: async () => {
      toast.success("Speler bijgewerkt.");
      setEditingId(null);
      await refresh();
    },
  });

  const setStatus = useMutation({
    mutationFn: async (membership: ManagedMembership) => {
      const status = membership.status === "active" ? "inactive" : "active";
      const { error } = await requireSupabase()
        .from("player_season_memberships")
        .update({
          status,
          left_on: status === "inactive" ? todayInAmsterdam() : null,
        })
        .eq("id", membership.id);
      if (error) throw error;
      return status;
    },
    onSuccess: async (status) => {
      toast.success(status === "active" ? "Speler weer aan de selectie toegevoegd." : "Speler naar het seizoensarchief verplaatst.");
      await refresh();
    },
  });

  const startEditing = (membership: ManagedMembership) => {
    setEditingId(membership.id);
    setEditingPlayer({
      firstName: membership.players.first_name,
      lastName: membership.players.last_name ?? "",
      gender: membership.players.gender,
      shirtNumber: String(membership.shirt_number),
      joinedOn: membership.joined_on,
      leftOn: membership.left_on ?? "",
      roles: roleChoices(membership.players.player_roles),
    });
  };

  if (!seasonId) return <PageState type="empty" title="Kies een seizoen">Spelers worden per seizoen beheerd.</PageState>;
  if (membershipsQuery.isLoading) return <PageState type="loading" />;
  if (membershipsQuery.isError) return <PageState type="error" />;

  const memberships = membershipsQuery.data ?? [];
  const active = memberships.filter((membership) => membership.status === "active");
  const inactive = memberships.filter((membership) => membership.status === "inactive");

  return (
    <div className="section-stack">
      {readOnly ? <ManagementMessage tone="warning">Dit seizoen is gearchiveerd. Spelers en lidmaatschappen zijn alleen-lezen.</ManagementMessage> : null}

      <Card>
        <CardHeader description="Shirtnummers worden precies opgeslagen zoals je ze invoert; meerdere gelijke hoofdposities zijn mogelijk.">
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><Plus size={18} aria-hidden="true" /> Nieuwe speler</span>
        </CardHeader>
        <PlayerForm
          idPrefix="new-player"
          value={newPlayer}
          onChange={setNewPlayer}
          onSubmit={() => createPlayer.mutate()}
          submitLabel="Speler toevoegen"
          busy={createPlayer.isPending}
          disabled={readOnly}
        />
        <AddExistingPlayer teamId={teamId} seasonId={seasonId} disabled={readOnly} />
      </Card>

      <Card>
        <CardHeader description={`${active.length} actief · ${inactive.length} in het seizoensarchief`}>
          Selectie
        </CardHeader>
        {memberships.length === 0 ? <PageState type="empty">Voeg de eerste speler aan dit seizoen toe.</PageState> : (
          <div className="table-shell">
            <table className="table">
              <thead>
                <tr><th>Nr.</th><th>Speler</th><th>Posities</th><th>Periode</th><th>Status</th><th>Acties</th></tr>
              </thead>
              <tbody>
                {memberships.map((membership) => (
                  <tr key={membership.id}>
                    <td className="table-number">{membership.shirt_number}</td>
                    <td><strong>{fullName(membership)}</strong><br /><span className="muted">{membership.players.gender}</span></td>
                    <td>
                      {[...(membership.players.player_roles ?? [])]
                        .sort((left, right) => left.priority - right.priority || left.role.localeCompare(right.role))
                        .map((role) => `${role.role}${role.priority > 1 ? ` (${role.priority})` : ""}`)
                        .join(" · ") || "–"}
                    </td>
                    <td>{membership.joined_on}{membership.left_on ? ` t/m ${membership.left_on}` : ""}</td>
                    <td><Badge tone={membership.status === "active" ? "active" : "archived"}>{membership.status === "active" ? "Actief" : "Inactief"}</Badge></td>
                    <td>
                      <div style={{ display: "flex", gap: 6 }}>
                        <Button size="icon" variant="ghost" disabled={readOnly} aria-label={`${fullName(membership)} bewerken`} onClick={() => startEditing(membership)}>
                          <Edit3 size={17} aria-hidden="true" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          disabled={readOnly || setStatus.isPending}
                          aria-label={membership.status === "active" ? `${fullName(membership)} inactief maken` : `${fullName(membership)} activeren`}
                          onClick={() => setStatus.mutate(membership)}
                        >
                          {membership.status === "active" ? <UserMinus size={17} aria-hidden="true" /> : <ArchiveRestore size={17} aria-hidden="true" />}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {editingId ? (
        <Card>
          <CardHeader description="Naam en rollen horen bij de speler; shirtnummer en datums bij dit team en seizoen.">
            Speler bewerken
          </CardHeader>
          <PlayerForm
            idPrefix={`edit-player-${editingId}`}
            value={editingPlayer}
            onChange={setEditingPlayer}
            onSubmit={() => updatePlayer.mutate()}
            onCancel={() => setEditingId(null)}
            submitLabel="Wijzigingen opslaan"
            busy={updatePlayer.isPending}
            disabled={readOnly}
            showLeftDate
          />
        </Card>
      ) : null}
    </div>
  );
}
