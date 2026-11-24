"use server";

import { redirect, unstable_rethrow } from "next/navigation";
import { supabaseServer } from "@/lib/hosted/auth";
import { buildExport } from "@/lib/hosted/export";
import { hostedContext } from "../deps";

/**
 * Account actions. The user id always comes from the session (requireUser via hostedContext), never
 * from input. Delete needs the exact typed word DELETE; the work is done by the database function
 * public.delete_self(), which takes no parameters and acts on auth.uid() only.
 */

export type DeleteState = { message: string } | null;

/** JSON text of the signed-in user's own profile, jobs and chats. No usage figures, ids of other users, or sign-in details. */
export async function exportMyData(): Promise<string> {
  const { user, stores } = await hostedContext();
  return buildExport(stores, user.id);
}

/** Deletes the signed-in user's rows, invite and sign-in through delete_self(), then signs out and goes to /sign-in. */
export async function deleteMyAccount(confirm: string): Promise<void> {
  await hostedContext(); // requireUser first: redirects to /sign-in without a valid session
  if (typeof confirm !== "string" || confirm.trim() !== "DELETE") {
    throw new Error("Type DELETE in capitals to confirm. Nothing was deleted.");
  }
  const client = await supabaseServer();
  let failed = false;
  try {
    const { error } = await client.rpc("delete_self");
    failed = Boolean(error);
  } catch {
    failed = true;
  }
  if (failed) throw new Error("Could not delete your account at step: delete account data. Try again, and tell the person who invited you if it keeps failing.");
  try {
    await client.auth.signOut();
  } catch {
    // The account is already gone; the session cookie is useless either way.
  }
  redirect("/sign-in");
}

/** The form's wrapper: turns a failure into a message on the page and lets the redirect through. */
export async function deleteAccountForm(_prev: DeleteState, formData: FormData): Promise<DeleteState> {
  try {
    await deleteMyAccount(String(formData.get("confirm") ?? ""));
  } catch (e) {
    unstable_rethrow(e);
    return { message: e instanceof Error ? e.message : "Could not delete your account." };
  }
  return null;
}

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
