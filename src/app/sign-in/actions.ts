"use server";

import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { isHosted } from "@/lib/hosted/mode";
import { normalizeEmail, supabaseServer } from "@/lib/hosted/auth";

export type SignInState = { status: "idle" | "error" | "sent"; message: string };

// Same text whether or not the email is invited, or the call failed: never reveal who is invited.
const NEUTRAL = "If that email has been invited, a sign-in link is on its way.";

export async function requestSignInLink(_prev: SignInState, formData: FormData): Promise<SignInState> {
  if (!isHosted()) notFound();

  const parsed = normalizeEmail(formData.get("email"));
  if (!parsed.ok) return { status: "error", message: parsed.message };

  try {
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host");
    const proto = h.get("x-forwarded-proto") ?? "https";
    const emailRedirectTo = host ? `${proto}://${host}/auth/callback` : undefined;

    const supabase = await supabaseServer();
    // The database trigger enforces the invite list; errors are deliberately swallowed.
    await supabase.auth.signInWithOtp({
      email: parsed.email,
      options: { shouldCreateUser: true, emailRedirectTo },
    });
  } catch {
    // Fall through to the neutral message.
  }
  return { status: "sent", message: NEUTRAL };
}
