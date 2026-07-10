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

interface AdminCodeBody {
  action?: "verify" | "update";
  pin?: string;
  newPin?: string;
}

Deno.serve(async (request: Request) => {
  const preflight = handlePreflight(request);
  if (preflight) return preflight;
  if (request.method !== "POST") return jsonResponse({ success: false, error: "Methode niet toegestaan." }, 405);

  try {
    const { database, user } = await requireServerContext(request);
    const body = (await request.json()) as AdminCodeBody;
    const action = body.action ?? "verify";

    const readState = async () => {
      const { data, error } = await database.rpc("get_admin_secret_state");
      if (error) throw error;
      return ((data as SecretState[] | null)?.[0] ?? null);
    };

    const checkCurrentPin = async (pin: string) => {
      const state = await readState();
      if (!state) return { ok: false, error: "De adminpincode is nog niet ingesteld." };
      if (state.locked_until && Date.parse(state.locked_until) > Date.now()) {
        return { ok: false, error: CREDENTIAL_LOCKOUT_MESSAGE };
      }

      const ok = await verifySecret(pin, state.secret_hash);
      const { data, error } = await database.rpc("finalize_admin_secret_attempt", {
        expected_secret_hash: state.secret_hash,
        succeeded: ok,
      });
      if (error) {
        if (isCredentialStateChange(error)) {
          return { ok: false, error: "De adminpincode is intussen gewijzigd. Probeer opnieuw." };
        }
        throw error;
      }
      return resolveCredentialAttempt(data, "Onjuiste pincode.");
    };

    if (action === "update") {
      if (!hasLiveAccess(user, "admin")) {
        return jsonResponse({ success: false, error: "Geen toestemming om de pincode te wijzigen." }, 403);
      }

      const current = await checkCurrentPin(normalizeSecret(body.pin));
      if (!current.ok) return jsonResponse({ success: false, error: current.error });

      const newPin = normalizeSecret(body.newPin);
      if (!validNewSecret(newPin)) {
        return jsonResponse({ success: false, error: "Gebruik een pincode van 4 tot en met 64 tekens." }, 400);
      }

      const { error } = await database.rpc("set_admin_secret_hash", {
        new_secret_hash: await hashSecret(newPin),
      });
      if (error) throw error;
      return jsonResponse({ success: true });
    }

    const result = await checkCurrentPin(normalizeSecret(body.pin));
    if (!result.ok) return jsonResponse({ success: false, error: result.error });

    const { error } = await database.auth.admin.updateUserById(user.id, {
      app_metadata: {
        houstand_role: "admin",
        team_id: null,
        access_expires_at: accessExpiry(),
      },
    });
    if (error) throw error;

    return jsonResponse({ success: true });
  } catch (error) {
    console.error("verify-admin-code failed", error);
    const message = error instanceof Error && error.message === "AUTH_REQUIRED"
      ? "Log opnieuw in en probeer het nogmaals."
      : "De pincode kon niet worden gecontroleerd.";
    return jsonResponse({ success: false, error: message }, 500);
  }
});
