import { requireUser, supabaseServer } from "@/lib/hosted/auth";
import { supabaseStores } from "@/lib/stores/supabase";
import type { Stores, UserId } from "@/lib/stores/types";

/**
 * What every hosted page and Server Action starts with: the signed-in, still-invited user (from the
 * session, never from input) and the stores bound to that user's own database session. requireUser()
 * runs first and redirects to /sign-in when there is no valid session.
 */
export async function hostedContext(): Promise<{ user: { id: UserId; email: string }; stores: Stores }> {
  const user = await requireUser();
  const stores = supabaseStores(await supabaseServer());
  return { user, stores };
}

export const todayIso = (): string => new Date().toISOString().slice(0, 10);
