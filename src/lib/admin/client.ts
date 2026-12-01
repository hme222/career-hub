import { createClient } from "@supabase/supabase-js";
import type { AdminClient } from "./supabase-admin";

/**
 * The service-role client for the owner hub's Friends page, built the same way scripts/hosted-admin.ts
 * builds it. The repo has no server-only package, so this refuses to run in a browser, and the key has no
 * NEXT_PUBLIC_ prefix so it is never bundled for one. Call only after the owner session check.
 */
export function makeAdminClient(url: string, key: string): AdminClient {
  if (typeof window !== "undefined") throw new Error("The admin client is server-only.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as AdminClient;
}
