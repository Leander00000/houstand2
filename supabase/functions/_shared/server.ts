import { createClient, type SupabaseClient, type User } from "npm:@supabase/supabase-js@2.110.2";

export interface ServerContext {
  database: SupabaseClient;
  user: User;
}

export function createServiceClient() {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !serviceKey) throw new Error("SERVER_CONFIGURATION_UNAVAILABLE");
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function requireServerContext(request: Request): Promise<ServerContext> {
  const authorization = request.headers.get("Authorization");
  const token = authorization?.replace(/^Bearer\s+/i, "");

  if (!token) throw new Error("AUTH_REQUIRED");

  const database = createServiceClient();
  const { data, error } = await database.auth.getUser(token);
  if (error || !data.user) throw new Error("AUTH_REQUIRED");

  return { database, user: data.user };
}

export function hasLiveAccess(user: User, role: "team" | "admin", teamId?: string) {
  const expiresAt = user.app_metadata?.access_expires_at;
  if (typeof expiresAt !== "string" || Date.parse(expiresAt) <= Date.now()) return false;
  if (user.app_metadata?.houstand_role !== role) return false;
  return role === "admin" || user.app_metadata?.team_id === teamId;
}

export function accessExpiry() {
  return new Date(Date.now() + 30 * 24 * 60 * 60 * 1_000).toISOString();
}
