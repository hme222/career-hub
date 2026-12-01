import Link from "next/link";
import { cookies } from "next/headers";
import { OWNER_SESSION_COOKIE } from "@/lib/owner-cookie";

const CLASS = "btn btn-primary !px-4 !py-1.5";

/**
 * The owner's way into her hub, always in the header. It only checks that the session cookie is present; the
 * dashboard itself verifies it and shows the Google sign-in when it is missing, expired or not hers.
 */
export async function OwnerAccountButton() {
  const signedIn = (await cookies()).has(OWNER_SESSION_COOKIE);
  return (
    <Link href="/dashboard" className={CLASS}>
      {signedIn ? "My hub" : "Sign in"}
    </Link>
  );
}

/** Shown while the cookie check streams in. */
export function SignInButtonFallback() {
  return (
    <Link href="/dashboard" className={CLASS}>
      Sign in
    </Link>
  );
}
