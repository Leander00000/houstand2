import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {
  CREDENTIAL_LOCKOUT_MESSAGE,
  isCredentialStateChange,
  resolveCredentialAttempt,
} from "../_shared/credential-attempt.ts";
import { handlePreflight, jsonResponse } from "../_shared/http.ts";
import { accessExpiry, hasLiveAccess, requireServerContext } from "../_shared/server.ts";
import {
  hashSecret,
  normalizeSecret,
  validNewSecret,
  verifySecret,
} from "../_shared/secrets.ts";

interface SecretState {
  secret_hash: string;
  failed_attempts: number;
  locked_until: string | null;
}

interface TeamCodeBody {
  action?: "verify" | "update";
  teamId?: string;
  code?: string;
  newCode?: string;
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (request: Request) => {
  const preflight = handlePreflight(request);
  if (preflight) return preflight;
  if (request.method !== "POST") return jsonResponse({ success: false, error: "Methode niet toegestaan." }, 405);

  try {
    const { database, user } = await requireServerContext(request);
    const body = (await request.json()) as TeamCodeBody;
    const action = body.action ?? "verify";
    const teamId = typeof body.teamId === "string" ? body.teamId : "";
    if (!uuidPattern.test(teamId)) {
      return jsonResponse({ success: false, error: "Ongeldig team." }, 400);
    }

    const readState = async () => {
      const { data, error } = await database.rpc("get_team_secret_state", {
        target_team_id: teamId,
      });
      if (error) throw error;
      return ((data as SecretState[] | null)?.[0] ?? null);
    };

    const checkCurrentCode = async (code: string) => {
      const state = await readState();
      if (!state) return { ok: false, error: "Voor dit team is nog geen toegangscode ingesteld." };
      if (state.locked_until && Date.parse(state.locked_until) > Date.now()) {
        return { ok: false, error: CREDENTIAL_LOCKOUT_MESSAGE };
      }

      const ok = await verifySecret(code, state.secret_hash);
      const { data, error } = await database.rpc("finalize_team_secret_attempt", {
        target_team_id: teamId,
        expected_secret_hash: state.secret_hash,
        succeeded: ok,
      });
      if (error) {
        if (isCredentialStateChange(error)) {
          return { ok: false, error: "De teamcode is intussen gewijzigd. Probeer opnieuw." };
        }
        throw error;
      }
      return resolveCredentialAttempt(data, "Onjuiste teamcode.");
    };

    if (action === "update") {
      const isAdmin = hasLiveAccess(user, "admin");
      const isTeam = hasLiveAccess(user, "team", teamId);
      if (!isAdmin && !isTeam) {
        return jsonResponse({ success: false, error: "Geen toestemming om deze code te wijzigen." }, 403);
      }

      const newCode = normalizeSecret(body.newCode);
      if (!validNewSecret(newCode)) {
        return jsonResponse({ success: false, error: "Gebruik een code van 4 tot en met 64 tekens." }, 400);
      }

      if (isTeam) {
        const current = await checkCurrentCode(normalizeSecret(body.code));
        if (!current.ok) return jsonResponse({ success: false, error: current.error });
      }

      const { error } = await database.rpc("set_team_secret_hash", {
        target_team_id: teamId,
        new_secret_hash: await hashSecret(newCode),
      });
      if (error) throw error;
      return jsonResponse({ success: true });
    }

    const result = await checkCurrentCode(normalizeSecret(body.code));
    if (!result.ok) return jsonResponse({ success: false, error: result.error });

    const { error } = await database.auth.admin.updateUserById(user.id, {
      app_metadata: {
        houstand_role: "team",
        team_id: teamId,
        access_expires_at: accessExpiry(),
      },
    });
    if (error) throw error;

    return jsonResponse({ success: true });
  } catch (error) {
    console.error("verify-team-code failed", error);
    const message = error instanceof Error && error.message === "AUTH_REQUIRED"
      ? "Log opnieuw in en probeer het nogmaals."
      : "De teamcode kon niet worden gecontroleerd.";
    return jsonResponse({ success: false, error: message }, 500);
  }
});
