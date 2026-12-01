import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { handleProxy, type ProxyClientFactory } from "./proxy";

function req(path: string, cookie?: string): NextRequest {
  return new NextRequest(`https://hub.example.test${path}`, {
    headers: cookie ? { cookie } : {},
  });
}

const SESSION = "sb-abcdefgh-auth-token=base64-xyz";

type GetUser = () => Promise<{ data: { user: { id: string } | null }; error: unknown }>;
const validUser: GetUser = async () => ({ data: { user: { id: "u1" } }, error: null });

/** Fake factory; getUser may rotate cookies through the adapter like @supabase/ssr does. */
function factory(
  getUser: GetUser,
  rotate?: { name: string; value: string }[],
): ProxyClientFactory & { calls: number } {
  const f = ((cookies) => {
    f.calls++;
    return {
      auth: {
        getUser: async () => {
          if (rotate) cookies.setAll(rotate);
          return getUser();
        },
      },
    };
  }) as ProxyClientFactory & { calls: number };
  f.calls = 0;
  return f;
}

const run = (path: string, cookie?: string, f = factory(validUser)) => handleProxy(req(path, cookie), f);

afterEach(() => vi.unstubAllEnvs());

describe("proxy, hosted mode", () => {
  const owner = [
    "/",
    "/dashboard",
    "/packets",
    "/api/auth/google",
    "/api/auth/google/callback",
    "/api/auth/signout",
    "/profile",
    "/chats",
    "/jobs",
    "/jobs/some-role",
    "/check",
    "/admin",
    "/admin/",
    "/Admin",
    "/hx",
    "/authx",
    // bypass variants
    "//dashboard",
    "/dashboard/",
    "/h%2Fx",
    "/H/profile",
    "/_nextx",
    "/sign-inx",
  ];
  for (const path of owner) {
    it(`404s ${path}`, async () => {
      vi.stubEnv("HUB_MODE", "hosted");
      expect((await run(path, SESSION)).status).toBe(404);
    });
  }

  it("allows /h/ and /h//x with a valid session", async () => {
    vi.stubEnv("HUB_MODE", "hosted");
    for (const path of ["/h/", "/h//x"]) {
      expect((await run(path, SESSION)).status, path).toBe(200);
    }
  });

  it("lets /h/profile through for a valid user and writes refreshed cookies onto the response", async () => {
    vi.stubEnv("HUB_MODE", "hosted");
    const f = factory(validUser, [{ name: "sb-abcdefgh-auth-token", value: "refreshed" }]);
    const res = await run("/h/profile", SESSION, f);
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
    expect(res.cookies.get("sb-abcdefgh-auth-token")?.value).toBe("refreshed");
  });

  it("redirects to /sign-in when there is no cookie, without calling Supabase", async () => {
    vi.stubEnv("HUB_MODE", "hosted");
    const f = factory(validUser);
    const res = await run("/h/profile", undefined, f);
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/sign-in");
    expect(f.calls).toBe(0);
  });

  it("redirects to /sign-in when Supabase reports no user", async () => {
    vi.stubEnv("HUB_MODE", "hosted");
    const res = await run("/h/profile", SESSION, factory(async () => ({ data: { user: null }, error: null })));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/sign-in");
  });

  it("redirects to /sign-in when getUser reports an error", async () => {
    vi.stubEnv("HUB_MODE", "hosted");
    const res = await run("/h/profile", SESSION, factory(async () => ({ data: { user: { id: "u1" } }, error: new Error("x") })));
    expect(res.status).toBe(307);
  });

  it("fails closed when getUser throws", async () => {
    vi.stubEnv("HUB_MODE", "hosted");
    const res = await run("/h/profile", SESSION, factory(async () => { throw new Error("network"); }));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/sign-in");
  });

  it("fails closed when the client cannot be built", async () => {
    vi.stubEnv("HUB_MODE", "hosted");
    const res = await handleProxy(req("/h/profile", SESSION), () => { throw new Error("no env"); });
    expect(res.status).toBe(307);
  });

  it("allows sign-in, auth callback, _next and static assets", async () => {
    vi.stubEnv("HUB_MODE", "hosted");
    for (const path of ["/sign-in", "/auth/callback", "/_next/static/chunk.js", "/favicon.ico", "/globe.svg"]) {
      expect((await run(path)).status, path).toBe(200);
    }
  });
});

describe("proxy, local mode", () => {
  for (const path of ["/h/profile", "/h", "/h/", "/sign-in", "/auth/callback"]) {
    it(`404s ${path}`, async () => {
      vi.stubEnv("HUB_MODE", "");
      expect((await run(path, SESSION)).status).toBe(404);
    });
  }

  it("leaves owner routes alone", async () => {
    vi.stubEnv("HUB_MODE", "");
    for (const path of ["/", "/dashboard", "/packets", "/api/auth/google", "/jobs/x"]) {
      expect((await run(path)).status, path).toBe(200);
    }
  });
});

describe("proxy, HUB_MODE unset (the owner's local hub, unchanged)", () => {
  it("serves owner routes and 404s the hosted-only paths, with or without Supabase env present", async () => {
    vi.stubEnv("HUB_MODE", undefined);
    for (const supabaseUrl of [undefined, "https://ref.supabase.example.test"]) {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", supabaseUrl);
      for (const path of ["/", "/dashboard", "/admin", "/packets", "/api/auth/google", "/jobs/x", "/favicon.ico"]) {
        expect((await run(path)).status, path).toBe(200);
      }
      for (const path of ["/h", "/h/profile", "/sign-in", "/auth/callback"]) {
        const f = factory(validUser);
        expect((await run(path, SESSION, f)).status, path).toBe(404);
        expect(f.calls, path).toBe(0);
      }
    }
  });
});

describe("proxy, HUB_MODE set to anything but exactly hosted (misconfiguration)", () => {
  for (const mode of ["Hosted", "HOSTED", "hosted ", " hosted", "local", "owner", "true", "1", " "]) {
    it(`404s every non-asset path, owner and hosted alike, for ${JSON.stringify(mode)}`, async () => {
      vi.stubEnv("HUB_MODE", mode);
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://ref.supabase.example.test");
      const f = factory(validUser);
      for (const path of ["/", "/dashboard", "/packets", "/api/auth/google", "/jobs/x", "/h", "/h/profile", "/sign-in", "/auth/callback"]) {
        expect((await run(path, SESSION, f)).status, path).toBe(404);
        expect((await handleProxy(actionPost(path, SESSION), f)).status, `${path} POST`).toBe(404);
      }
      expect(f.calls).toBe(0);
    });
  }

  it("still serves static assets so the 404 itself renders", async () => {
    vi.stubEnv("HUB_MODE", "Hosted");
    for (const path of ["/_next/static/chunk.js", "/favicon.ico", "/globe.svg"]) {
      expect((await run(path)).status, path).toBe(200);
    }
  });
});

/**
 * Server Actions are not separate routes: Next sends them as a POST to the page that uses them, with a
 * `Next-Action` header (node_modules/next/dist/docs/01-app/02-guides/server-actions.md, proxy section). So the
 * proxy sees them like any other request to that path: an /h/* action needs a session, and an owner path stays a
 * 404 for POST just as for GET, whatever headers the caller adds.
 */
function actionPost(path: string, cookie?: string): NextRequest {
  return new NextRequest(`https://hub.example.test${path}`, {
    method: "POST",
    headers: {
      "next-action": "7f00000000000000000000000000000000000000",
      "content-type": "text/plain;charset=UTF-8",
      origin: "https://hub.example.test",
      accept: "text/x-component",
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(["$K1"]),
  });
}

describe("proxy, hosted mode, Server Action POSTs", () => {
  it("lets a Server Action POST to /h/* through for a valid session, and checks the session", async () => {
    vi.stubEnv("HUB_MODE", "hosted");
    for (const path of ["/h/jobs/123", "/h/profile", "/h/account", "/h/chat"]) {
      const f = factory(validUser);
      const res = await handleProxy(actionPost(path, SESSION), f);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("location"), path).toBeNull();
      expect(f.calls, path).toBe(1);
    }
  });

  it("redirects a Server Action POST to /h/* with no session or no user to /sign-in", async () => {
    vi.stubEnv("HUB_MODE", "hosted");
    const none = await handleProxy(actionPost("/h/jobs/123"), factory(validUser));
    expect(none.status).toBe(307);
    expect(new URL(none.headers.get("location")!).pathname).toBe("/sign-in");
    const noUser = await handleProxy(actionPost("/h/jobs/123", SESSION), factory(async () => ({ data: { user: null }, error: null })));
    expect(noUser.status).toBe(307);
  });

  it("lets the sign-in action POST through without a session", async () => {
    vi.stubEnv("HUB_MODE", "hosted");
    expect((await handleProxy(actionPost("/sign-in"), factory(validUser))).status).toBe(200);
  });

  it("404s owner paths for POST, with or without an action header, as for GET", async () => {
    vi.stubEnv("HUB_MODE", "hosted");
    for (const path of ["/", "/dashboard", "/admin", "/packets", "/jobs", "/jobs/some-role", "/check", "/profile", "/api/auth/google/callback", "/api/auth/signout"]) {
      const f = factory(validUser);
      expect((await handleProxy(actionPost(path, SESSION), f)).status, `${path} action`).toBe(404);
      const plain = new NextRequest(`https://hub.example.test${path}`, { method: "POST", headers: { cookie: SESSION }, body: "x" });
      expect((await handleProxy(plain, f)).status, `${path} plain POST`).toBe(404);
      expect((await run(path, SESSION)).status, `${path} GET`).toBe(404);
      expect(f.calls, path).toBe(0);
    }
  });
});
