"use server";

import { after } from "next/server";
import { notFound } from "next/navigation";
import { isHosted } from "@/lib/hosted/mode";
import { siteUrl } from "@/lib/hosted/site";
import { normalizeEmail, supabaseServer } from "@/lib/hosted/auth";

export type SignInState = { status: "idle" | "error" | "sent"; message: string };

// Same text whether or not the email is invited, or the call failed: never reveal who is invited.
const NEUTRAL = "If that email has been invited, a sign-in link is on its way.";

export async function requestSignInLink(_prev: SignInState, formData: FormData): Promise<SignInState> {
  if (!isHosted()) notFound();

  const parsed = normalizeEmail(formData.get("email"));
  if (!parsed.ok) return { status: "error", message: parsed.message };

  const base = siteUrl();
  if (!base) {
    console.error("[sign-in] NEXT_PUBLIC_SITE_URL is missing or not an http(s) URL");
    return { status: "error", message: "Sign-in is not available right now." };
  }
  const emailRedirectTo = new URL("/auth/callback", base).toString();

  // Runs after the response is sent, so latency never reveals whether the email is invited.
  // The database trigger enforces the invite list. Logs carry no email and no error text.
  after(async () => {
    try {
      const supabase = await supabaseServer();
      const { error } = await supabase.auth.signInWithOtp({
        email: parsed.email,
        options: { shouldCreateUser: true, emailRedirectTo },
      });
      if (error) console.error("[sign-in] sign-in link request returned an error");
    } catch {
      console.error("[sign-in] sign-in link request failed");
    }
  });
  return { status: "sent", message: NEUTRAL };
}
