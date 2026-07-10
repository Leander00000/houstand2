import { describe, expect, it } from "vitest";
import {
  CREDENTIAL_LOCKOUT_MESSAGE,
  isCredentialStateChange,
  resolveCredentialAttempt,
} from "./credential-attempt";

const now = Date.parse("2026-07-10T14:00:00.000Z");

describe("credential attempt finalization", () => {
  it("accepts only a database-approved attempt", () => {
    expect(resolveCredentialAttempt([{
      accepted: true,
      failed_attempts: 0,
      locked_until: null,
    }], "Onjuist.", now)).toEqual({ ok: true });
  });

  it("keeps the wrong-code message before the fifth failure", () => {
    expect(resolveCredentialAttempt([{
      accepted: false,
      failed_attempts: 4,
      locked_until: null,
    }], "Onjuiste teamcode.", now)).toEqual({
      ok: false,
      error: "Onjuiste teamcode.",
    });
  });

  it("uses the lockout message when the database starts the lock", () => {
    expect(resolveCredentialAttempt([{
      accepted: false,
      failed_attempts: 0,
      locked_until: "2026-07-10T14:15:00.000Z",
    }], "Onjuist.", now)).toEqual({
      ok: false,
      error: CREDENTIAL_LOCKOUT_MESSAGE,
    });
  });

  it("fails closed for malformed or contradictory RPC results", () => {
    expect(() => resolveCredentialAttempt([], "Onjuist.", now)).toThrow(
      "INVALID_CREDENTIAL_ATTEMPT_RESULT",
    );
    expect(() => resolveCredentialAttempt([{
      accepted: true,
      failed_attempts: 0,
      locked_until: "2026-07-10T14:15:00.000Z",
    }], "Onjuist.", now)).toThrow(
      "INCONSISTENT_CREDENTIAL_ATTEMPT_RESULT",
    );
  });

  it("recognizes a hash change reported by either finalizer", () => {
    expect(isCredentialStateChange({ message: "TEAM_SECRET_STATE_CHANGED" })).toBe(true);
    expect(isCredentialStateChange({ message: "ADMIN_SECRET_STATE_CHANGED" })).toBe(true);
    expect(isCredentialStateChange({ message: "TEAM_SECRET_LOCKED" })).toBe(false);
  });
});
