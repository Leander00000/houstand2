import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LineupEditor } from "@/features/match-detail/LineupEditor";
import type { EditableLineupSet, MatchPlayer, PresenceByPlayer } from "@/features/match-detail/types";

const supabase = vi.hoisted(() => {
  const rpc = vi.fn().mockResolvedValue({ error: null });
  const gt = vi.fn().mockResolvedValue({ error: null });
  const secondEq = vi.fn(() => ({ gt }));
  const firstEq = vi.fn(() => ({ eq: secondEq }));
  const remove = vi.fn(() => ({ eq: firstEq }));
  const upsert = vi.fn().mockResolvedValue({ error: null });
  const from = vi.fn(() => ({ upsert, delete: remove }));
  return { client: { rpc, from }, rpc, from, upsert, remove, firstEq, secondEq, gt };
});

vi.mock("@/lib/supabase", () => ({ requireSupabase: () => supabase.client }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const players: MatchPlayer[] = [
  { id: "p1", name: "Ada", shirtNumber: 1, gender: "V", roles: [{ role: "S", priority: 1 }] },
  { id: "p2", name: "Bo", shirtNumber: 2, gender: "M", roles: [{ role: "S", priority: 1 }] },
  { id: "p3", name: "Cato", shirtNumber: 3, gender: "V", roles: [{ role: "M", priority: 1 }] },
  { id: "p4", name: "Daan", shirtNumber: 4, gender: "M", roles: [{ role: "M", priority: 1 }] },
  { id: "p5", name: "Evi", shirtNumber: 5, gender: "V", roles: [{ role: "B", priority: 1 }] },
  { id: "p6", name: "Finn", shirtNumber: 6, gender: "M", roles: [{ role: "B", priority: 1 }] },
];

const presence = Object.fromEntries(players.map((player) => [player.id, "present"])) as PresenceByPlayer;
const initialSets: EditableLineupSet[] = [{
  setNumber: 1,
  playingSystem: "2S",
  hasLibero: false,
  positions: ["S", "M", "B", "B", "M", "S"].map((role, positionIndex) => ({
    positionIndex,
    role: role as "S" | "M" | "B",
    playerId: null,
  })),
}];

interface RenderEditorOptions {
  readOnly?: boolean;
}

function editor(options: RenderEditorOptions = {}): ReactElement {
  return (
    <LineupEditor
      matchId="match"
      teamId="team"
      players={players}
      presence={presence}
      initialSets={initialSets}
      defaultSystem="2S"
      defaultHasLibero={false}
      minFemale={0}
      readOnly={options.readOnly ?? false}
    />
  );
}

function renderEditor(options: RenderEditorOptions = {}) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const wrap = (content: ReactElement) => <QueryClientProvider client={queryClient}>{content}</QueryClientProvider>;
  const view = render(wrap(editor(options)));
  return {
    ...view,
    rerenderEditor: (next: RenderEditorOptions) => view.rerender(wrap(editor(next))),
  };
}

describe("LineupEditor autosave", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("flushes the latest edit when navigating away inside the debounce window", async () => {
    const view = renderEditor();
    const setter = screen.getAllByLabelText("Setter in set 1")[0];
    fireEvent.change(setter, { target: { value: "p1" } });
    fireEvent.change(setter, { target: { value: "p2" } });

    expect(supabase.rpc).not.toHaveBeenCalled();
    view.unmount();

    await waitFor(() => expect(supabase.rpc).toHaveBeenCalled());
    expect(supabase.rpc.mock.calls[0]?.[1]).toMatchObject({
      target_match_id: "match",
      target_team_id: "team",
      target_set_number: 1,
      lineup: [expect.objectContaining({ position_index: 0, player_id: "p2", role: "S" })],
    });
  });

  it("drops a queued edit when the season becomes read-only", async () => {
    const view = renderEditor();
    fireEvent.change(screen.getAllByLabelText("Setter in set 1")[0], { target: { value: "p1" } });

    view.rerenderEditor({ readOnly: true });
    view.unmount();
    await act(async () => Promise.resolve());

    expect(supabase.rpc).not.toHaveBeenCalled();
    expect(supabase.from).not.toHaveBeenCalled();
  });
});
