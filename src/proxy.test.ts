import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "./proxy";

function req(path: string, cookie?: string): NextRequest {
  return new NextRequest(`https://hub.example.test${path}`, {
    headers: cookie ? { cookie } : {},
  });
}

const SESSION = "sb-abcdefgh-auth-token=base64-xyz";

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
  ];
  for (const path of owner) {
    it(`404s ${path}`, () => {
      vi.stubEnv("HUB_MODE", "hosted");
      expect(proxy(req(path, SESSION)).status).toBe(404);
    });
  }

  it("lets /h/profile through with a session cookie", () => {
    vi.stubEnv("HUB_MODE", "hosted");
    const res = proxy(req("/h/profile", SESSION));
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("accepts a chunked session cookie", () => {
    vi.stubEnv("HUB_MODE", "hosted");
    expect(proxy(req("/h", "sb-abcdefgh-auth-token.0=aaa; sb-abcdefgh-auth-token.1=bbb")).status).toBe(200);
  });

  it("redirects /h/profile to /sign-in without a session cookie", () => {
    vi.stubEnv("HUB_MODE", "hosted");
    const res = proxy(req("/h/profile"));
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/sign-in");
  });

  it("does not treat unrelated cookies as a session", () => {
    vi.stubEnv("HUB_MODE", "hosted");
    const res = proxy(req("/h/profile", "hub_session=abc; other=1"));
    expect(res.status).toBe(307);
  });

  it("allows sign-in, auth callback, _next and static assets", () => {
    vi.stubEnv("HUB_MODE", "hosted");
    for (const path of ["/sign-in", "/auth/callback", "/_next/static/chunk.js", "/favicon.ico", "/globe.svg"]) {
      expect(proxy(req(path)).status, path).toBe(200);
    }
  });
});

describe("proxy, local mode", () => {
  for (const path of ["/h/profile", "/h", "/sign-in", "/auth/callback"]) {
    it(`404s ${path}`, () => {
      expect(proxy(req(path, SESSION)).status).toBe(404);
    });
  }

  it("leaves owner routes alone", () => {
    for (const path of ["/", "/dashboard", "/packets", "/api/auth/google", "/jobs/x"]) {
      expect(proxy(req(path)).status, path).toBe(200);
    }
  });
});
