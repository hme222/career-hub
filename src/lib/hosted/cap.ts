import { INPUT_PER_M, OUTPUT_PER_M } from "../ai/ask-claude";

/**
 * AI spending cap for hosted friends' hubs. The estimate is reserved before the call,
 * the reservation is settled to actual cost afterwards, and the global monthly ceiling
 * is the hard stop. Both limits come from env and default to 0, which means AI is off.
 * Messages and logs here name fields, never values.
 */

export type CapConfig = { perUserCents: number; ceilingCents: number };

export const CAP_ENV = { perUser: "AI_CAP_PER_USER_CENTS", ceiling: "AI_CEILING_CENTS" } as const;

/** Whole cents from a cap env value, or null when it is missing or not a whole number (the cap then reads as 0). */
export function parseCapCents(value: string | undefined): number | null {
  const raw = value?.trim();
  if (!raw || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

function centsFromEnv(name: string): number {
  return parseCapCents(process.env[name]) ?? 0;
}

export function capConfig(): CapConfig {
  return {
    perUserCents: centsFromEnv(CAP_ENV.perUser),
    ceilingCents: centsFromEnv(CAP_ENV.ceiling),
  };
}

/**
 * Worst-case cost in whole cents, rounded up. `text` is the exact input sent (system prompt plus the exact
 * messages, escaped as sent). Input is counted as one token per UTF-8 byte: a token is never shorter than one
 * byte, so this is never fewer tokens than the real count, whatever the script (emoji, CJK). Output is counted
 * at the max.
 */
export function estimateCents(text: string, maxOutputTokens: number): number {
  const inTokens = typeof text === "string" ? Buffer.byteLength(text, "utf8") : 0;
  const outTokens = Number.isFinite(maxOutputTokens) ? Math.max(0, maxOutputTokens) : 0;
  const dollars = (inTokens * INPUT_PER_M + outTokens * OUTPUT_PER_M) / 1_000_000;
  return Math.max(1, Math.ceil(dollars * 100));
}

export type CapDeps = {
  reserve(est: number, cap: number, ceiling: number): Promise<boolean>;
  settle(reserved: number, actual: number): Promise<void>;
};

export type BudgetResult<T> = { ok: true; value: T } | { ok: false; message: string };

export const CAP_REFUSAL = "AI answers are not available for your hub right now. Everything else in the hub still works.";

/**
 * `deps` may be a factory, so a server that cannot build the usage client (for example a missing
 * service-role key) fails closed to the refusal instead of crashing the page. Any failure to reserve
 * (factory or RPC) is the refusal too, and the model is never called. Logs are fixed text, never values.
 */
export async function withAiBudget<T>(
  deps: CapDeps | (() => CapDeps),
  estimate: number,
  run: () => Promise<{ result: T; actualCents: number }>,
): Promise<BudgetResult<T>> {
  const { perUserCents, ceilingCents } = capConfig();
  // SQL takes whole cents: round the reservation up once and use that same number for reserve and settle.
  const est = Number.isFinite(estimate) ? Math.max(0, Math.ceil(estimate)) : 0;
  if (est <= 0 || perUserCents <= 0 || ceilingCents <= 0) return { ok: false, message: CAP_REFUSAL };
  let d: CapDeps;
  let reserved: boolean;
  try {
    d = typeof deps === "function" ? deps() : deps;
    reserved = await d.reserve(est, perUserCents, ceilingCents);
  } catch {
    console.error("ai cap: could not reserve; AI refused for this request");
    return { ok: false, message: CAP_REFUSAL };
  }
  if (!reserved) return { ok: false, message: CAP_REFUSAL };

  let out: { result: T; actualCents: number };
  try {
    out = await run();
  } catch (err) {
    try {
      await d.settle(est, 0);
    } catch {
      console.error("ai cap: could not release reservation after a failed call");
    }
    throw err;
  }
  try {
    // Whole cents, rounded up. Non-finite falls back to the reservation (never toward free); negative is 0.
    const a = out.actualCents;
    const actual = Number.isFinite(a) ? Math.max(0, Math.ceil(a)) : est;
    await d.settle(est, actual);
  } catch {
    // The answer was already paid for; keep it. The reservation stays held, which errs toward the cap.
    console.error("ai cap: could not settle reservation");
  }
  return { ok: true, value: out.result };
}

/** The slice of a Supabase client the cap needs; the real client is injected later. */
export type RpcClient = {
  rpc(name: string, args: Record<string, unknown>): Promise<{ data: unknown; error: { message: string } | null }>;
};

/**
 * `client` must be the server-only service-role client: the usage functions are executable
 * by service_role only. Use it for these two calls and nothing else, never to read or write
 * friends' data. `userId` is the signed-in user the usage belongs to.
 */
export function capDeps(client: RpcClient, userId: string): CapDeps {
  return {
    async reserve(est, cap, ceiling) {
      const { data, error } = await client.rpc("reserve_ai_usage", { p_user_id: userId, est_cents: est, per_user_cap: cap, ceiling });
      if (error) throw new Error("reserve_ai_usage failed");
      return data === true;
    },
    async settle(reserved, actual) {
      const { error } = await client.rpc("settle_ai_usage", { p_user_id: userId, reserved, actual });
      if (error) throw new Error("settle_ai_usage failed");
    },
  };
}
