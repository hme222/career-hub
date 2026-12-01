import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createServerClient } from "@supabase/ssr";
import type { UserId } from "@/lib/stores/types";

/**
 * Hosted-mode auth. Anon key only. The service-role key is used by the owner's admin
 * script and, server-side only, by src/lib/hosted/usage-client.ts for the two usage
 * RPCs; never here. Who may sign in is enforced by the database (invite trigger); who may
 * keep using the hub is enforced here by requireUser().
 */

/** The slice of a Supabase client that requireUser needs; tests pass fakes. */
export interface AuthClient {
  auth: {
    getUser(): Promise<{
      data: { user: { id: string; email?: string | null } | null };
      error: unknown;
    }>;
  };
  rpc(fn: string): PromiseLike<{ data: unknown; error: unknown }>;
}

export type InviteChecker = (client: AuthClient) => Promise<boolean>;

/** Calls the security-definer is_invited() function. Fails closed. */
export const isInvited: InviteChecker = async (client) => {
  const { data, error } = await client.rpc("is_invited");
  return !error && data === true;
};

export async function supabaseServer() {
  // Cookies first: under Cache Components this is where `next build` stops
  // prerendering a hosted route, so a local build without Supabase settings
  // still succeeds. The settings check below then runs only at request time.
  const jar = await cookies();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error("NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set in hosted mode");
  }
  return createServerClient(url, anonKey, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) jar.set(name, value, options);
        } catch {
          // Called from a Server Component, which cannot set cookies. Tolerated here:
          // persisting refreshed tokens is the proxy's job (src/proxy.ts), which
          // refreshes the session on every /h request before this code runs.
        }
      },
    },
  });
}

export async function requireUser(
  deps: { client?: AuthClient; isInvited?: InviteChecker } = {},
): Promise<{ id: UserId; email: string }> {
  const client = deps.client ?? ((await supabaseServer()) as unknown as AuthClient);
  const check = deps.isInvited ?? isInvited;

  const { data, error } = await client.auth.getUser();
  const user = data.user;
  if (error || !user || !user.email) redirect("/sign-in");
  if (!(await check(client))) redirect("/sign-in");
  return { id: user.id, email: user.email };
}

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmail(
  raw: unknown,
): { ok: true; email: string } | { ok: false; message: string } {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!email) return { ok: false, message: "Enter your email address." };
  if (email.length > 254 || !EMAIL_SHAPE.test(email)) {
    return { ok: false, message: "That email address doesn't look right. Check it and try again." };
  }
  return { ok: true, email };
}
