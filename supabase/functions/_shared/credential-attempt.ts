export const CREDENTIAL_LOCKOUT_MESSAGE =
  "Te veel pogingen. Probeer het over 15 minuten opnieuw.";

interface FinalizedCredentialAttempt {
  accepted: boolean;
  failed_attempts: number;
  locked_until: string | null;
}

export type CredentialCheckResult =
  | { ok: true }
  | { ok: false; error: string };

function isFinalizedCredentialAttempt(
  value: unknown,
): value is FinalizedCredentialAttempt {
  if (!value || typeof value !== "object") return false;
  const attempt = value as Record<string, unknown>;
  return (
    typeof attempt.accepted === "boolean" &&
    Number.isInteger(attempt.failed_attempts) &&
    (attempt.locked_until === null || typeof attempt.locked_until === "string")
  );
}

export function resolveCredentialAttempt(
  data: unknown,
  wrongCredentialMessage: string,
  now = Date.now(),
): CredentialCheckResult {
  const attempt = Array.isArray(data) ? data[0] : null;
  if (!isFinalizedCredentialAttempt(attempt)) {
    throw new Error("INVALID_CREDENTIAL_ATTEMPT_RESULT");
  }

  const lockExpiry = attempt.locked_until === null
    ? null
    : Date.parse(attempt.locked_until);
  if (lockExpiry !== null && Number.isNaN(lockExpiry)) {
    throw new Error("INVALID_CREDENTIAL_LOCK_EXPIRY");
  }

  if (attempt.accepted) {
    if (lockExpiry !== null && lockExpiry > now) {
      throw new Error("INCONSISTENT_CREDENTIAL_ATTEMPT_RESULT");
    }
    return { ok: true };
  }

  return lockExpiry !== null && lockExpiry > now
    ? { ok: false, error: CREDENTIAL_LOCKOUT_MESSAGE }
    : { ok: false, error: wrongCredentialMessage };
}

export function isCredentialStateChange(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const message = (error as { message?: unknown }).message;
  return typeof message === "string" && message.includes("SECRET_STATE_CHANGED");
}
