import { connection } from "next/server";
import { NextResponse } from "next/server";
import { isHosted } from "@/lib/hosted/mode";
import { siteUrl } from "@/lib/hosted/site";
import { supabaseServer } from "@/lib/hosted/auth";

export async function GET(request: Request) {
  // Always request time: HUB_MODE may differ between build and runtime, so never prerender this.
  await connection();
  if (!isHosted()) return new NextResponse("Not found", { status: 404 });

  // Redirect targets come from configuration, never from request headers.
  const base = siteUrl();
  if (!base) {
    console.error("[auth/callback] NEXT_PUBLIC_SITE_URL is missing or not an http(s) URL");
    return new NextResponse("Sign-in is not available right now.", { status: 503 });
  }

  const code = new URL(request.url).searchParams.get("code");
  if (code) {
    try {
      const supabase = await supabaseServer();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(new URL("/h", base));
    } catch {
      // Fall through to the failure redirect.
    }
  }
  // No code, error text or token in the failure URL.
  return NextResponse.redirect(new URL("/sign-in", base));
}
