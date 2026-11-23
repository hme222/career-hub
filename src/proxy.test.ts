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
