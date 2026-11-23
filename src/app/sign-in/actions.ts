"use server";

import { notFound } from "next/navigation";
import { isHosted } from "@/lib/hosted/mode";
import { siteUrl } from "@/lib/hosted/site";
import { normalizeEmail, supabaseServer } from "@/lib/hosted/auth";

// The response time is the same for every email: at least MIN_RESPONSE_MS (so a fast
// rejection of an uninvited address looks like a slow email dispatch), at most
// MAX_RESPONSE_MS (so a hung request cannot hold the form open).
// (Not exported: a "use server" file may only export async functions.)
const MIN_RESPONSE_MS = 2000;
const MAX_RESPONSE_MS = 5000;

const sleep = (ms: number, timers: ReturnType<typeof setTimeout>[]) =>
  new Promise<void>((resolve) => {
    timers.push(setTimeout(resolve, ms));
  });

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

  // Runs inside the request, so the PKCE code-verifier cookie (written by auth-js before
  // the network call) goes out on this response. The database trigger enforces the invite
  // list. Logs carry no email and no error text. This promise never rejects.
  const otp = (async () => {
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
  })();

  const timers: ReturnType<typeof setTimeout>[] = [];
  try {
    await Promise.all([
      sleep(MIN_RESPONSE_MS, timers),
      Promise.race([otp, sleep(MAX_RESPONSE_MS, timers)]),
    ]);
  } finally {
    timers.forEach(clearTimeout);
  }
  return { status: "sent", message: NEUTRAL };
}
