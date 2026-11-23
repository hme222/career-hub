import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT:${to}`);
  },
}));
vi.mock("next/headers", () => ({ cookies: async () => ({ getAll: () => [], set: () => {} }) }));

import { isInvited, normalizeEmail, requireUser, type AuthClient } from "./auth";

function fakeClient(opts: {
  user?: { id: string; email?: string | null } | null;
  authError?: unknown;
  rpc?: { data: unknown; error: unknown };
}): AuthClient & { rpcCalls: string[] } {
  const rpcCalls: string[] = [];
  return {
    rpcCalls,
    auth: {
      getUser: async () => ({ data: { user: opts.user ?? null }, error: opts.authError ?? null }),
    },
    rpc: async (fn: string) => {
      rpcCalls.push(fn);
      return opts.rpc ?? { data: true, error: null };
    },
  };
}

describe("requireUser", () => {
  it("returns the id and email for a valid, invited user", async () => {
    const client = fakeClient({ user: { id: "u1", email: "a@b.co" } });
    await expect(requireUser({ client })).resolves.toEqual({ id: "u1", email: "a@b.co" });
  });

  it("redirects to /sign-in when there is no user", async () => {
    const client = fakeClient({ user: null });
    await expect(requireUser({ client })).rejects.toThrow("REDIRECT:/sign-in");
    expect(client.rpcCalls).toEqual([]);
  });

  it("redirects when the session check errors", async () => {
    const client = fakeClient({ user: { id: "u1", email: "a@b.co" }, authError: new Error("jwt expired") });
    await expect(requireUser({ client })).rejects.toThrow("REDIRECT:/sign-in");
  });

  it("redirects when the user has no email", async () => {
    const client = fakeClient({ user: { id: "u1", email: null } });
    await expect(requireUser({ client })).rejects.toThrow("REDIRECT:/sign-in");
  });

  it("redirects when the invite was revoked after sign-in (injected checker)", async () => {
    const client = fakeClient({ user: { id: "u1", email: "a@b.co" } });
    const checker = vi.fn(async () => false);
    await expect(requireUser({ client, isInvited: checker })).rejects.toThrow("REDIRECT:/sign-in");
    expect(checker).toHaveBeenCalledWith(client);
  });

  it("default checker calls the is_invited rpc and fails closed on errors", async () => {
    const revoked = fakeClient({ user: { id: "u1", email: "a@b.co" }, rpc: { data: false, error: null } });
    await expect(requireUser({ client: revoked })).rejects.toThrow("REDIRECT:/sign-in");
    expect(revoked.rpcCalls).toEqual(["is_invited"]);

    const broken = fakeClient({ user: { id: "u1", email: "a@b.co" }, rpc: { data: true, error: new Error("boom") } });
    await expect(requireUser({ client: broken })).rejects.toThrow("REDIRECT:/sign-in");
  });
});

describe("isInvited", () => {
  it("is true only for an error-free true", async () => {
    expect(await isInvited(fakeClient({ rpc: { data: true, error: null } }))).toBe(true);
    expect(await isInvited(fakeClient({ rpc: { data: "true", error: null } }))).toBe(false);
    expect(await isInvited(fakeClient({ rpc: { data: null, error: null } }))).toBe(false);
  });
});

describe("normalizeEmail", () => {
  it("trims and lowercases", () => {
    expect(normalizeEmail("  Friend@Example.COM ")).toEqual({ ok: true, email: "friend@example.com" });
  });
  it("rejects empty input naming the field", () => {
    const r = normalizeEmail("   ");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/email/i);
  });
  it("rejects malformed input and non-strings", () => {
    for (const bad of ["nope", "a@b", "a b@c.co", "@c.co", null, 5]) {
      expect(normalizeEmail(bad as unknown).ok, String(bad)).toBe(false);
    }
  });
});
