import { useEffect, useState, type PropsWithChildren } from "react";
import type { Session } from "@supabase/supabase-js";
import { AuthContext, type AccessRole } from "@/providers/AuthContext";
import { isSupabaseConfigured, requireSupabase, supabase } from "@/lib/supabase";

interface ParsedAccess {
  role: AccessRole;
  teamId: string | null;
  expiresAt: string | null;
}

const noAccess: ParsedAccess = { role: null, teamId: null, expiresAt: null };

function parseAccess(session: Session | null): ParsedAccess {
  if (!session) return noAccess;
  const metadata = session.user.app_metadata;
  const role = metadata.houstand_role;
  const expiresAt = typeof metadata.access_expires_at === "string" ? metadata.access_expires_at : null;
  if ((role !== "team" && role !== "admin") || !expiresAt || Date.parse(expiresAt) <= Date.now()) {
    return noAccess;
  }

  return {
    role,
    teamId: role === "team" && typeof metadata.team_id === "string" ? metadata.team_id : null,
    expiresAt,
  };
}

export function AuthProvider({ children }: PropsWithChildren) {
  const [access, setAccess] = useState<ParsedAccess>(noAccess);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!supabase) return;
    let active = true;

    void supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setAccess(parseAccess(data.session));
      setLoading(false);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, session) => {
      setAccess(parseAccess(session));
      setLoading(false);
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const ensureSession = async () => {
    const client = requireSupabase();
    const { data: current } = await client.auth.getSession();
    if (current.session) return;
    const { error } = await client.auth.signInAnonymously();
    if (error) throw error;
  };

  const refreshAccess = async () => {
    const { data, error } = await requireSupabase().auth.refreshSession();
    if (error) throw error;
    const parsed = parseAccess(data.session);
    setAccess(parsed);
    return parsed;
  };

  const verifyTeam = async (teamId: string, code: string) => {
    await ensureSession();
    const { data, error } = await requireSupabase().functions.invoke("verify-team-code", {
      body: { teamId, code },
    });
    if (error) throw error;
    if (!data?.success) throw new Error(data?.error ?? "Onjuiste teamcode.");
    const refreshed = await refreshAccess();
    if (refreshed.role !== "team" || refreshed.teamId !== teamId) {
      throw new Error("De teamtoegang kon niet worden bevestigd.");
    }
  };

  const verifyAdmin = async (pin: string) => {
    await ensureSession();
    const { data, error } = await requireSupabase().functions.invoke("verify-admin-code", {
      body: { action: "verify", pin },
    });
    if (error) throw error;
    if (!data?.success) throw new Error(data?.error ?? "Onjuiste pincode.");
    const refreshed = await refreshAccess();
    if (refreshed.role !== "admin") throw new Error("De admintoegang kon niet worden bevestigd.");
  };

  const logout = async () => {
    if (supabase) await supabase.auth.signOut();
    setAccess(noAccess);
  };

  return (
    <AuthContext.Provider value={{ ...access, loading, verifyTeam, verifyAdmin, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
