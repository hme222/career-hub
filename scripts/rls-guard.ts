/**
 * Guard for `npm run test:rls`, which creates and deletes users and rows in the Supabase project it connects to.
 * It runs only when RLS_TEST_ALLOWED_HOST equals the host of NEXT_PUBLIC_SUPABASE_URL. Set RLS_TEST_ALLOWED_HOST
 * only in the dev project's env file, never next to production keys. Messages name variables, never values.
 */
export function checkRlsTarget(env: Record<string, string | undefined>): { ok: true } | { ok: false; message: string } {
  const allowed = env.RLS_TEST_ALLOWED_HOST?.trim().toLowerCase();
  let host = "";
  try {
    host = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? "").host.toLowerCase();
  } catch {
    return { ok: false, message: "Refusing to run: NEXT_PUBLIC_SUPABASE_URL is not a valid URL." };
  }
  if (!allowed) return { ok: false, message: "Refusing to run: set RLS_TEST_ALLOWED_HOST to the dev project's host (only in the dev env file)." };
  if (!host || host !== allowed) {
    return { ok: false, message: "Refusing to run: RLS_TEST_ALLOWED_HOST does not match the host of NEXT_PUBLIC_SUPABASE_URL. Never run test:rls with production keys loaded." };
  }
  return { ok: true };
}
