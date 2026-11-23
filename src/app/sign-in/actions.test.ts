import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const pending: Promise<unknown>[] = [];
vi.mock("next/server", () => ({
  after: (fn: () => Promise<void>) => {
    pending.push(fn());
  },
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

const otp = vi.fn();
vi.mock("@/lib/hosted/auth", async () => {
  const real = await vi.importActual<typeof import("@/lib/hosted/auth")>("@/lib/hosted/auth");
  return {
    normalizeEmail: real.normalizeEmail,
    supabaseServer: async () => ({ auth: { signInWithOtp: otp } }),
  };
});

import { requestSignInLink } from "./actions";

const idle = { status: "idle" as const, message: "" };
const form = (email: string) => {
  const f = new FormData();
  f.set("email", email);
  return f;
};

beforeEach(() => {
  pending.length = 0;
  otp.mockReset();
  vi.stubEnv("HUB_MODE", "hosted");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://hub.example.test/some/path");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("requestSignInLink", () => {
  it("returns the same result whether the OTP resolves, errors, rejects or is slow", async () => {
    const outcomes: (() => Promise<unknown>)[] = [
      async () => ({ error: null }),
      async () => ({ error: { message: "Database error saving new user" } }),
      async () => { throw new Error("smtp down"); },
      () => new Promise(() => {}), // never settles
    ];
    vi.spyOn(console, "error").mockImplementation(() => {});
    const results = [];
    for (const outcome of outcomes) {
      otp.mockImplementationOnce(outcome);
      results.push(await requestSignInLink(idle, form("Friend@Example.com")));
    }
    expect(new Set(results.map((r) => JSON.stringify(r))).size).toBe(1);
    expect(results[0]).toEqual({
      status: "sent",
      message: "If that email has been invited, a sign-in link is on its way.",
    });
  });

  it("uses the configured site origin for emailRedirectTo and a normalized email", async () => {
    otp.mockResolvedValue({ error: null });
    await requestSignInLink(idle, form("  Friend@Example.com "));
    await Promise.all(pending);
    expect(otp).toHaveBeenCalledWith({
      email: "friend@example.com",
      options: { shouldCreateUser: true, emailRedirectTo: "https://hub.example.test/auth/callback" },
    });
  });

  it("is not influenced by forged forwarding headers (headers are never read)", async () => {
    vi.doMock("next/headers", () => ({
      headers: async () => new Headers({ "x-forwarded-host": "evil.test", host: "evil.test" }),
    }));
    otp.mockResolvedValue({ error: null });
    await requestSignInLink(idle, form("a@b.co"));
    await Promise.all(pending);
    const call = otp.mock.calls[0][0];
    expect(call.options.emailRedirectTo).toBe("https://hub.example.test/auth/callback");
  });

  it("logs a fixed message with no values and does not call Supabase when the site URL is unset or invalid", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const bad of ["", "ftp://hub.example.test", "not a url"]) {
      vi.stubEnv("NEXT_PUBLIC_SITE_URL", bad);
      const r = await requestSignInLink(idle, form("a@b.co"));
      expect(r).toEqual({ status: "error", message: "Sign-in is not available right now." });
    }
    expect(otp).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledTimes(3);
    for (const args of log.mock.calls) {
      expect(args).toEqual(["[sign-in] NEXT_PUBLIC_SITE_URL is missing or not an http(s) URL"]);
    }
  });

  it("logs OTP failures without the email", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    otp.mockResolvedValue({ error: { message: "rate limit for a@b.co" } });
    await requestSignInLink(idle, form("a@b.co"));
    await Promise.all(pending);
    expect(JSON.stringify(log.mock.calls)).not.toContain("a@b.co");
    expect(log).toHaveBeenCalled();
  });

  it("still rejects bad input by naming the field", async () => {
    const r = await requestSignInLink(idle, form("nope"));
    expect(r.status).toBe("error");
    expect(otp).not.toHaveBeenCalled();
  });
});
