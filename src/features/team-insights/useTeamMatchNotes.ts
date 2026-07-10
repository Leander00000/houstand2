import { useQuery } from "@tanstack/react-query";
import { isSupabaseConfigured, requireSupabase } from "@/lib/supabase";

export interface TeamMatchNote {
  id: string;
  match_id: string;
  team_id: string;
  notes: string;
  updated_at: string;
}

export function useTeamMatchNotes(teamId: string) {
  return useQuery({
    queryKey: ["match-notes", teamId],
    enabled: isSupabaseConfigured && Boolean(teamId),
    queryFn: async () => {
      const { data, error } = await requireSupabase()
        .from("match_notes")
        .select("id,match_id,team_id,notes,updated_at")
        .eq("team_id", teamId);
      if (error) throw error;
      return (data ?? []) as TeamMatchNote[];
    },
  });
}
