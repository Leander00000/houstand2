import { createClient } from "@supabase/supabase-js";

const url = process.env.TARGET_SUPABASE_URL;
const key = process.env.TARGET_SUPABASE_KEY;
const adminPin = process.env.TEST_ADMIN_PIN;
if (!url || !key || !adminPin) {
  throw new Error("TARGET_SUPABASE_URL, TARGET_SUPABASE_KEY, and TEST_ADMIN_PIN are required.");
}

const database = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: anonymous, error: signInError } = await database.auth.signInAnonymously();
if (signInError || !anonymous.session) {
  throw signInError ?? new Error("Anonymous session was not created.");
}

const { data: verification, error: verificationError } = await database.functions.invoke(
  "verify-admin-code",
  { body: { action: "verify", pin: adminPin } },
);
if (verificationError) throw verificationError;
if (!verification?.success) throw new Error(verification?.error ?? "Admin verification failed.");

const { data: refreshed, error: refreshError } = await database.auth.refreshSession();
if (refreshError) throw refreshError;
if (refreshed.user?.app_metadata?.houstand_role !== "admin") {
  throw new Error("The refreshed session did not receive admin access metadata.");
}

await database.auth.signOut();
console.log("Anonymous sign-in, admin PIN verification, and 30-day access claim: PASS");
