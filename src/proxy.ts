import { NextResponse, type NextRequest } from "next/server";
import { isHosted } from "@/lib/hosted/mode";

/**
 * Request-layer gate. Only an optimistic check: it looks for a Supabase session
 * cookie, nothing more. Real session validation and the invite (revocation)
 * check live in requireUser().
 */

const HOSTED_ONLY = ["/h", "/sign-in", "/auth"];
// Files in public/ and src/app (favicon). Owner routes never contain a dot.
const STATIC_FILE = /^\/[^/]+\.(?:ico|svg|png|jpg|jpeg|webp|gif|txt|woff2?)$/;

function under(path: string, base: string): boolean {
  return path === base || path.startsWith(`${base}/`);
}

// @supabase/ssr stores the session as sb-<project-ref>-auth-token, split into
// .0, .1 ... chunks when large.
function hasSessionCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name) && c.value !== "");
}

const notFound = () => new NextResponse("Not found", { status: 404 });

export function proxy(request: NextRequest): NextResponse {
  const path = request.nextUrl.pathname;
  const hostedOnly = HOSTED_ONLY.some((base) => under(path, base));

  if (!isHosted()) return hostedOnly ? notFound() : NextResponse.next();

  if (under(path, "/_next") || STATIC_FILE.test(path)) return NextResponse.next();
  if (!hostedOnly) return notFound();

  if (under(path, "/h") && !hasSessionCookie(request)) {
    return NextResponse.redirect(new URL("/sign-in", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
