"use server";

import { refresh } from "next/cache";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { makeAdminClient } from "@/lib/admin/client";
import { addInvite, revokeInvite, signInWhere, type ActionResult } from "@/lib/admin/friends";
import { readEnv } from "@/lib/admin/supabase-admin";
import { hubMode } from "@/lib/hosted/mode";

/**
 * Server Actions for the Friends page. They are reachable by direct POST, so each one checks the owner
 * hub mode (owner only) and the owner session first. They change only the invites table and send nothing to anyone.
 */

export type InviteState = ActionResult | null;

const NOT_OWNER: ActionResult = { ok: false, message: "Sign in as the hub owner first." };
const NOT_HERE: ActionResult = { ok: false, message: "Not available here." };

/** Only the local owner hub serves these, even if a hosted deployment holds the key and an owner session. */
async function refusal(): Promise<ActionResult | null> {
  if (hubMode() !== "owner") return NOT_HERE;
  if (!(await isOwnerSignedIn())) return NOT_OWNER;
  return null;
}

function client(): { ok: true; client: ReturnType<typeof makeAdminClient> } | { ok: false; result: ActionResult } {
  const env = readEnv(process.env);
  if (!env.ok) return { ok: false, result: { ok: false, message: `Not set up yet. Missing: ${env.missing.join(", ")}.` } };
  try {
    return { ok: true, client: makeAdminClient(env.url, env.key) };
  } catch {
    return { ok: false, result: { ok: false, message: "Couldn't connect just now. Try again." } };
  }
}

export async function addInviteAction(_prev: InviteState, formData: FormData): Promise<InviteState> {
  const no = await refusal();
  if (no) return no;
  const c = client();
  if (!c.ok) return c.result;
  const result = await addInvite(c.client, String(formData.get("email") ?? ""), signInWhere(process.env));
  if (result.ok) refresh();
  return result;
}

export async function revokeInviteAction(email: string): Promise<ActionResult> {
  const no = await refusal();
  if (no) return no;
  const c = client();
  if (!c.ok) return c.result;
  const result = await revokeInvite(c.client, typeof email === "string" ? email : "");
  if (result.ok) refresh();
  return result;
}
