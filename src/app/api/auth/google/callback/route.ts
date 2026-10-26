import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { completeSignIn } from "@/lib/dashboard/gmail";
import { startSession } from "@/lib/dashboard/session";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const jar = await cookies();
  const expected = jar.get("oauth_state")?.value;
  jar.delete("oauth_state");
  const fail = (code: string) =>
    NextResponse.redirect(new URL(`/dashboard?error=${code}`, request.url));

  const code = url.searchParams.get("code");
  if (!code || !expected || url.searchParams.get("state") !== expected) return fail("bad-state");

  try {
    const email = await completeSignIn(code);
    if (!email || email !== process.env.OWNER_EMAIL?.trim().toLowerCase()) return fail("not-owner");
    await startSession(email);
  } catch {
    return fail("sign-in-failed");
  }
  return NextResponse.redirect(new URL("/dashboard", request.url));
}
