import { createClient } from "@supabase/supabase-js";
import type { RpcClient } from "./cap";

/**
 * The ONLY place the hosted app creates a service-role client, and it is used for exactly two
 * database calls: reserve_ai_usage and settle_ai_usage (through capDeps in cap.ts). Never read or
 * write a friend's data with it; friend data goes through the stores with the user's own session.
 * Import it from Server Actions only. The repo has no server-only package, so this module refuses
 * to run in a browser, and the key has no NEXT_PUBLIC_ prefix so it is never bundled for one.
 */

export function usageClient(): RpcClient {
  if (typeof window !== "undefined") throw new Error("usage-client is server-only.");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("The AI usage client is not configured on the server.");
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as RpcClient;
}
