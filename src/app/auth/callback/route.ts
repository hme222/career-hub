import { connection } from "next/server";
import { NextResponse } from "next/server";
import { isHosted } from "@/lib/hosted/mode";
import { supabaseServer } from "@/lib/hosted/auth";

export async function GET(request: Request) {
  // Always request time: HUB_MODE may differ between build and runtime, so never prerender this.
  await connection();
  if (!isHosted()) return new NextResponse("Not found", { status: 404 });

  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code) {
    try {
      const supabase = await supabaseServer();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) return NextResponse.redirect(new URL("/h", url));
    } catch {
      // Fall through to the failure redirect.
    }
  }
  // No code, error text or token in the failure URL.
  return NextResponse.redirect(new URL("/sign-in", url));
}
