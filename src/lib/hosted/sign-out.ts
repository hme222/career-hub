"use server";

import { redirect } from "next/navigation";
import { supabaseServer } from "./auth";

/** Ends this browser's session and goes to /sign-in. Needs no signed-in user: signing out twice is harmless. */
export async function signOutAction(): Promise<void> {
  const client = await supabaseServer();
  try {
    await client.auth.signOut();
  } catch {
    // Redirecting is what matters; the proxy and requireUser reject a dead session anyway.
  }
  redirect("/sign-in");
}
