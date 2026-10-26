import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authUrl, googleConfigured } from "@/lib/dashboard/gmail";
import { newOAuthState } from "@/lib/dashboard/session";

export async function GET(request: Request) {
  if (!googleConfigured()) {
    return NextResponse.redirect(new URL("/dashboard?error=google-not-configured", request.url));
  }
  const state = newOAuthState();
  (await cookies()).set("oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return NextResponse.redirect(authUrl(state));
}
