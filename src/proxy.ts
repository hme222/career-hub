import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import { hubMode } from "@/lib/hosted/mode";

/**
 * Request-layer gate. For /h/* it follows the standard @supabase/ssr pattern:
 * a client bound to the request and response cookies calls getUser(), so
 * rotated tokens are written onto the response (Server Components cannot
 * persist them). The invite/revocation check stays in requireUser().
 *
 * Modes (see hubMode): HUB_MODE unset or empty is the owner's local hub, served as before with the hosted-only
 * paths returning 404. Exactly "hosted" serves only the hosted allow-list. Any other value is a misconfiguration:
 * every path except static assets returns 404, so a typo never exposes the owner routes or the hosted ones.
 */

const HOSTED_ONLY = ["/h", "/sign-in", "/auth"];
// Files in public/ and src/app (favicon). Owner routes never contain a dot.
const STATIC_FILE = /^\/[^/]+\.(?:ico|svg|png|jpg|jpeg|webp|gif|txt|woff2?)$/;

type CookieToSet = { name: string; value: string; options?: Record<string, unknown> };

export interface ProxyAuthClient {
  auth: { getUser(): Promise<{ data: { user: { id: string } | null }; error: unknown }> };
}
export interface CookieAdapter {
  getAll(): { name: string; value: string }[];
  setAll(cookies: CookieToSet[]): void;
}
export type ProxyClientFactory = (cookies: CookieAdapter) => ProxyAuthClient;

const defaultFactory: ProxyClientFactory = (cookies) => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) throw new Error("Supabase env is not set");
  return createServerClient(url, anonKey, { cookies });
};

function under(path: string, base: string): boolean {
  return path === base || path.startsWith(`${base}/`);
}

const notFound = () => new NextResponse("Not found", { status: 404 });

export async function handleProxy(
  request: NextRequest,
  makeClient: ProxyClientFactory,
): Promise<NextResponse> {
  const path = request.nextUrl.pathname;
  const hostedOnly = HOSTED_ONLY.some((base) => under(path, base));

  const mode = hubMode();
  if (mode === "owner") return hostedOnly ? notFound() : NextResponse.next();

  if (under(path, "/_next") || STATIC_FILE.test(path)) return NextResponse.next();
  if (mode !== "hosted") return notFound();
  if (!hostedOnly) return notFound();
  if (!under(path, "/h")) return NextResponse.next();

  const toSignIn = () => NextResponse.redirect(new URL("/sign-in", request.url));
  // Cheap pre-check: no Supabase session cookie (sb-<ref>-auth-token[.N]) means no user.
  const hasCookie = request.cookies
    .getAll()
    .some((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name) && c.value !== "");
  if (!hasCookie) return toSignIn();

  let response = NextResponse.next({ request });
  try {
    const client = makeClient({
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
      },
    });
    const { data, error } = await client.auth.getUser();
    if (error || !data.user) return toSignIn();
  } catch {
    return toSignIn(); // fail closed
  }
  return response;
}

export function proxy(request: NextRequest): Promise<NextResponse> {
  return handleProxy(request, defaultFactory);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
