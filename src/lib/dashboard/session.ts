import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { OWNER_SESSION_COOKIE } from "@/lib/owner-cookie";

/**
 * Single-owner session: a signed cookie set after Google sign-in, valid only
 * if the Google account matches OWNER_EMAIL. No database involved.
 */

const COOKIE = OWNER_SESSION_COOKIE;
const MAX_AGE_SECONDS = 60 * 60 * 24 * 7;

function secret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s) throw new Error("SESSION_SECRET is not set in .env.local");
  return s;
}

function sign(value: string): string {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

export function ownerEmail(): string | undefined {
  return process.env.OWNER_EMAIL?.trim().toLowerCase();
}

export async function startSession(email: string): Promise<void> {
  const payload = Buffer.from(
    JSON.stringify({ email, exp: Date.now() + MAX_AGE_SECONDS * 1000 }),
  ).toString("base64url");
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
  });
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

export async function isOwnerSignedIn(): Promise<boolean> {
  const raw = (await cookies()).get(COOKIE)?.value;
  const owner = ownerEmail();
  if (!raw || !owner) return false;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return false;
  const expected = sign(payload);
  if (sig.length !== expected.length) return false;
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
  try {
    const { email, exp } = JSON.parse(Buffer.from(payload, "base64url").toString());
    return typeof exp === "number" && exp > Date.now() && email?.toLowerCase() === owner;
  } catch {
    return false;
  }
}

export function newOAuthState(): string {
  return randomBytes(16).toString("base64url");
}
