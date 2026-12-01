/**
 * Shared, owner-only pieces for talking to the hosted Supabase project with the service-role key:
 * the npm run hosted-admin script (scripts/hosted-admin.ts) and the local owner hub's Friends page
 * (src/app/admin/). Never imported by hosted code (src/app/h/imports.test.ts forbids src/lib/admin/).
 * Errors carry only a step name, never values from the database or the environment.
 */

export type DbError = { message: string; code?: string } | null;
type SelectResult = { data: Record<string, unknown>[] | null; error: DbError };

export type AuthUser = { id: string; email?: string | null; created_at?: string | null; last_sign_in_at?: string | null };

/** The slice of the Supabase client these callers use, so tests can inject a fake. */
export interface AdminClient {
  from(table: string): {
    select(columns: string): PromiseLike<SelectResult> & { eq(column: string, value: unknown): PromiseLike<SelectResult> };
    insert(row: Record<string, unknown>): PromiseLike<{ error: DbError }>;
    delete(): { eq(column: string, value: unknown): PromiseLike<{ error: DbError }> };
  };
  auth: {
    admin: {
      listUsers(params: { page: number; perPage: number }): PromiseLike<{ data: { users: AuthUser[] } | null; error: DbError }>;
      deleteUser(id: string): PromiseLike<{ error: DbError }>;
    };
  };
}

/** Failure carrying only a step name, never values from the database or the environment. */
export class StepError extends Error {
  constructor(readonly step: string) {
    super(step);
  }
}

export async function step<T extends { error: DbError }>(name: string, p: PromiseLike<T> | (() => PromiseLike<T>)): Promise<T> {
  let res: T;
  try {
    res = await (typeof p === "function" ? p() : p);
  } catch {
    throw new StepError(name);
  }
  if (res.error) throw new StepError(name);
  return res;
}

export const URL_VAR = "SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL)";
export const KEY_VAR = "SUPABASE_SERVICE_ROLE_KEY";

export function readEnv(
  env: Record<string, string | undefined>,
): { ok: true; url: string; key: string } | { ok: false; missing: string[]; message: string } {
  // SUPABASE_URL wins; .env.local normally only has NEXT_PUBLIC_SUPABASE_URL, so fall back to it.
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const missing = [...(url ? [] : [URL_VAR]), ...(key ? [] : [KEY_VAR])];
  if (missing.length) return { ok: false, missing, message: `Missing environment variable(s): ${missing.join(", ")}. Set them in .env.local.` };
  return { ok: true, url: url as string, key: key as string };
}

export function normalizeEmail(raw: string | undefined | null): string | null {
  const e = (raw ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

export type ListedUser = { id: string; email: string; created_at: string | null; last_sign_in_at: string | null };

/** Every auth user with an email, all pages. `stopAt` ends early once that (lowercase) email is found. */
export async function listAllUsers(client: AdminClient, stopAt?: string): Promise<ListedUser[]> {
  const found: ListedUser[] = [];
  for (let page = 1; ; page++) {
    const { data } = await step("list auth users", () => client.auth.admin.listUsers({ page, perPage: 1000 }));
    const users = data?.users ?? [];
    for (const u of users) {
      if (!u.email) continue;
      const email = u.email.toLowerCase();
      found.push({ id: u.id, email, created_at: u.created_at ?? null, last_sign_in_at: u.last_sign_in_at ?? null });
      if (stopAt && email === stopAt) return found;
    }
    if (users.length === 0) return found;
  }
}
