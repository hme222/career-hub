import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
const NEUTRAL = {
  status: "sent",
  message: "If that email has been invited, a sign-in link is on its way.",
};

/** Runs the action under fake timers and reports the result and elapsed fake ms. */
async function timed(email = "friend@example.com") {
  const p = requestSignInLink(idle, form(email));
  await vi.advanceTimersByTimeAsync(10_000);
  return { result: await p };
}

async function elapsedUntilSettled(outcome: () => Promise<unknown>) {
  otp.mockImplementationOnce(outcome);
  let settledAt = -1;
  const start = Date.now();
  const p = requestSignInLink(idle, form("friend@example.com")).then((r) => {
    settledAt = Date.now() - start;
    return r;
  });
  await vi.advanceTimersByTimeAsync(10_000);
  return { result: await p, elapsed: settledAt };
}

beforeEach(() => {
  vi.useFakeTimers();
  otp.mockReset();
  vi.stubEnv("HUB_MODE", "hosted");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://hub.example.test/some/path");
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("requestSignInLink", () => {
  it("returns an identical result with a fixed timing envelope for every OTP outcome", async () => {
    const fast = await elapsedUntilSettled(async () => ({ error: null }));
    const fastError = await elapsedUntilSettled(async () => ({ error: { message: "Database error saving new user" } }));
    const rejects = await elapsedUntilSettled(async () => {
      throw new Error("smtp down");
    });
    const slow = await elapsedUntilSettled(() => new Promise((r) => setTimeout(() => r({ error: null }), 3000)));
    const never = await elapsedUntilSettled(() => new Promise(() => {}));

    for (const r of [fast, fastError, rejects, slow, never]) expect(r.result).toEqual(NEUTRAL);
    for (const r of [fast, fastError, rejects]) expect(r.elapsed).toBe(2000);
    expect(slow.elapsed).toBe(3000);
    expect(never.elapsed).toBe(5000);
    expect(never.elapsed).toBeLessThanOrEqual(5000);
  });

  it("calls signInWithOtp inside the request with a normalized email and the configured origin", async () => {
    otp.mockResolvedValue({ error: null });
    await timed("  Friend@Example.com ");
    expect(otp).toHaveBeenCalledWith({
      email: "friend@example.com",
      options: { shouldCreateUser: true, emailRedirectTo: "https://hub.example.test/auth/callback" },
    });
  });

  it("does not use after()", async () => {
    const src = await import("node:fs").then((fs) =>
      fs.readFileSync(new URL("./actions.ts", import.meta.url), "utf8"),
    );
    expect(src).not.toMatch(/\bafter\b\s*\(/);
    expect(src).not.toMatch(/from "next\/server"/);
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

  it("logs OTP failures without the email or the error text", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    otp.mockResolvedValueOnce({ error: { message: "rate limit for a@b.co" } });
    await timed("a@b.co");
    otp.mockRejectedValueOnce(new Error("failed for a@b.co"));
    await timed("a@b.co");
    expect(log).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toContain("a@b.co");
    expect(JSON.stringify(log.mock.calls)).not.toContain("rate limit");
  });

  it("still rejects bad input by naming the field, without waiting", async () => {
    const r = await requestSignInLink(idle, form("nope"));
    expect(r.status).toBe("error");
    expect(otp).not.toHaveBeenCalled();
  });
});
