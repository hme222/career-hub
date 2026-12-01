import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const owner = vi.hoisted(() => ({ signedIn: false }));
const made = vi.hoisted(() => ({ count: 0, invites: [] as { email: string }[] }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/dashboard/session", () => ({ isOwnerSignedIn: async () => owner.signedIn }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("@/lib/admin/client", () => ({
  makeAdminClient: () => {
    made.count++;
    const res = (data: Record<string, unknown>[]) => Promise.resolve({ data, error: null });
    return {
      from: () => ({
        select: () => Object.assign(res(made.invites), { eq: (_c: string, v: unknown) => res(made.invites.filter((r) => r.email === v)) }),
        insert: (row: { email: string }) => (made.invites.push(row), Promise.resolve({ error: null })),
        delete: () => ({
          eq: (_c: string, v: unknown) => ((made.invites = made.invites.filter((r) => r.email !== v)), Promise.resolve({ error: null })),
        }),
      }),
    };
  },
}));

const { addInviteAction, revokeInviteAction } = await import("./actions");

const form = (email: string) => {
  const fd = new FormData();
  fd.set("email", email);
  return fd;
};

beforeEach(() => {
  owner.signedIn = false;
  made.count = 0;
  made.invites = [];
  vi.stubEnv("SUPABASE_URL", "https://ref.example.test");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "sentinel-key");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
  vi.stubEnv("HUB_MODE", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("Friends Server Actions", () => {
  it("refuse without the owner session and never build the service-role client", async () => {
    expect(await addInviteAction(null, form("dee@example.test"))).toEqual({ ok: false, message: "Sign in as the hub owner first." });
    expect(await revokeInviteAction("dee@example.test")).toEqual({ ok: false, message: "Sign in as the hub owner first." });
    expect(made.count).toBe(0);
  });

  it("refuse outside the owner hub (hosted or misconfigured), even with an owner session", async () => {
    owner.signedIn = true;
    for (const mode of ["hosted", "Hosted"]) {
      vi.stubEnv("HUB_MODE", mode);
      expect(await addInviteAction(null, form("dee@example.test"))).toEqual({ ok: false, message: "Not available here." });
      expect(await revokeInviteAction("dee@example.test")).toEqual({ ok: false, message: "Not available here." });
    }
    expect(made.count).toBe(0);
  });

  it("name missing variables, never values, when not set up", async () => {
    owner.signedIn = true;
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
    const res = await addInviteAction(null, form("dee@example.test"));
    expect(res).toEqual({ ok: false, message: "Not set up yet. Missing: SUPABASE_SERVICE_ROLE_KEY." });
    expect(made.count).toBe(0);
  });

  it("add and revoke for the owner, saying nothing was sent", async () => {
    owner.signedIn = true;
    const added = await addInviteAction(null, form("Dee@Example.test"));
    expect(added).toEqual({ ok: true, message: "Added. Nothing was sent: tell dee@example.test yourself that they can sign in at the hub's sign-in page." });
    const revoked = await revokeInviteAction("dee@example.test");
    expect(revoked?.ok).toBe(true);
    expect(revoked?.message).toContain("They can no longer sign in to the hub, but they keep their account and data.");
    expect(made.invites).toEqual([]);
  });
});
