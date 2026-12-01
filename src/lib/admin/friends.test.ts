import { describe, expect, it, vi } from "vitest";

// Next resolves "server-only" itself; the package is not installed, so stub it for vitest.
vi.mock("server-only", () => ({}));
import type { AdminClient } from "./supabase-admin";
import {
  addInvite,
  buildFriends,
  capCents,
  capsFromEnv,
  capText,
  formatCents,
  formatDay,
  loadFriendsPage,
  meterPercent,
  revokeInvite,
  signInWhere,
  utcMonth,
} from "./friends";

const KEY = "sentinel-service-role-key-123";
const URL_SENTINEL = "https://sentinel-project-ref.example.test";
const ENV = { SUPABASE_URL: URL_SENTINEL, SUPABASE_SERVICE_ROLE_KEY: KEY };

type Row = Record<string, unknown>;
type User = { id: string; email?: string | null; created_at?: string; last_sign_in_at?: string | null };

function makeFake(opts: { tables?: Record<string, Row[]>; users?: User[]; failOn?: string; throwOn?: string } = {}) {
  const tables: Record<string, Row[]> = { invites: [], ai_usage: [], ai_usage_retired: [], ...(opts.tables ?? {}) };
  const users = [...(opts.users ?? [])];
  const calls: string[] = [];
  const fail = (key: string) => (opts.failOn === key ? { message: `boom ${KEY} ${URL_SENTINEL}` } : null);
  const maybeThrow = (key: string) => {
    if (opts.throwOn === key) throw new Error(`thrown ${KEY}`);
  };
  const client: AdminClient = {
    from(table) {
      return {
        select() {
          calls.push(`select:${table}`);
          maybeThrow(`select:${table}`);
          const p = Promise.resolve({ data: [...(tables[table] ?? [])], error: fail(`select:${table}`) });
          return Object.assign(p, {
            eq(col: string, val: unknown) {
              calls.push(`select:${table}:${col}`);
              return Promise.resolve({ data: (tables[table] ?? []).filter((r) => r[col] === val), error: fail(`select:${table}`) });
            },
          });
        },
        insert(row: Row) {
          calls.push(`insert:${table}`);
          const error = fail(`insert:${table}`);
          if (!error) tables[table].push({ ...row });
          return Promise.resolve({ error });
        },
        delete() {
          return {
            eq(col: string, val: unknown) {
              calls.push(`delete:${table}:${String(val)}`);
              const error = fail(`delete:${table}`);
              if (!error) tables[table] = tables[table].filter((r) => r[col] !== val);
              return Promise.resolve({ error });
            },
          };
        },
      };
    },
    auth: {
      admin: {
        listUsers({ page, perPage }) {
          calls.push(`listUsers:${page}`);
          const per = Math.min(perPage, 2); // force pagination in tests
          return Promise.resolve({ data: { users: users.slice((page - 1) * per, page * per) }, error: fail("listUsers") });
        },
        deleteUser() {
          calls.push("auth.deleteUser");
          return Promise.resolve({ error: null });
        },
      },
    },
  };
  return { client, tables, calls };
}

const MONTH = "2026-12";
const NOW = new Date("2026-12-15T12:00:00Z");

describe("formatCents", () => {
  it("formats whole cents as dollars", () => {
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(42)).toBe("$0.42");
    expect(formatCents(100)).toBe("$1.00");
    expect(formatCents(123456)).toBe("$1,234.56");
  });
});

describe("utcMonth", () => {
  it("uses the UTC month, like the script's usage command", () => {
    expect(utcMonth(new Date("2026-12-01T00:30:00Z"))).toBe("2026-12");
    expect(utcMonth(new Date("2026-11-30T23:59:00Z"))).toBe("2026-11");
  });
});

describe("formatDay", () => {
  it("shows a short date in the given time zone", () => {
    expect(formatDay("2026-11-03T10:00:00Z", "UTC")).toBe("Nov 3, 2026");
  });
  it("returns null for a missing or unreadable date", () => {
    expect(formatDay(null, "UTC")).toBeNull();
    expect(formatDay("not a date", "UTC")).toBeNull();
  });
});

describe("capsFromEnv", () => {
  it("reads whole-number cents", () => {
    expect(capsFromEnv({ AI_CAP_PER_USER_CENTS: "100", AI_CEILING_CENTS: "500" })).toEqual({ perUser: { kind: "cents", cents: 100 }, ceiling: { kind: "cents", cents: 500 } });
  });
  it("tells missing apart from set-but-not-a-whole-number, never inventing a number", () => {
    expect(capsFromEnv({})).toEqual({ perUser: { kind: "missing" }, ceiling: { kind: "missing" } });
    expect(capsFromEnv({ AI_CAP_PER_USER_CENTS: " ", AI_CEILING_CENTS: "" })).toEqual({ perUser: { kind: "missing" }, ceiling: { kind: "missing" } });
    expect(capsFromEnv({ AI_CAP_PER_USER_CENTS: "1.5", AI_CEILING_CENTS: "100c" })).toEqual({ perUser: { kind: "invalid" }, ceiling: { kind: "invalid" } });
  });
  it("keeps an explicit 0", () => {
    expect(capsFromEnv({ AI_CAP_PER_USER_CENTS: "0", AI_CEILING_CENTS: "0" })).toEqual({ perUser: { kind: "cents", cents: 0 }, ceiling: { kind: "cents", cents: 0 } });
  });
});

describe("capText and capCents", () => {
  it("says what a missing or invalid cap means for AI, as cap.ts reads it (0 = AI off)", () => {
    expect(capText({ kind: "missing" })).toBe("not set (reads as $0: AI off)");
    expect(capText({ kind: "invalid" })).toBe("not a whole number of cents (reads as $0: AI off)");
    expect(capText({ kind: "cents", cents: 250 })).toBe("$2.50");
  });
  it("gives cents only for a usable value", () => {
    expect(capCents({ kind: "cents", cents: 250 })).toBe(250);
    expect(capCents({ kind: "missing" })).toBeNull();
    expect(capCents({ kind: "invalid" })).toBeNull();
  });
});

describe("meterPercent", () => {
  it("is the share of the cap, clamped to 0..100", () => {
    expect(meterPercent(42, 100)).toBe(42);
    expect(meterPercent(250, 100)).toBe(100);
    expect(meterPercent(0, 100)).toBe(0);
  });
  it("is null without a usable cap", () => {
    expect(meterPercent(10, null)).toBeNull();
    expect(meterPercent(10, 0)).toBeNull();
  });
});

describe("signInWhere", () => {
  it("names the hosted sign-in page when the site URL is a real host", () => {
    expect(signInWhere({ NEXT_PUBLIC_SITE_URL: "https://hub.example.test/some/path" })).toBe("https://hub.example.test/sign-in");
  });
  it("falls back to plain words when unset, invalid or local", () => {
    for (const v of [undefined, "", "nope", "javascript:alert(1)", "http://localhost:3100", "http://127.0.0.1:3100"]) {
      expect(signInWhere({ NEXT_PUBLIC_SITE_URL: v }), String(v)).toBe("the hub's sign-in page");
    }
  });
});

describe("buildFriends", () => {
  const caps = { perUser: { kind: "cents", cents: 100 }, ceiling: { kind: "cents", cents: 500 } } as const;
  const users = [
    { id: "u1", email: "Ann@Example.test", created_at: "2026-11-01T10:00:00Z", last_sign_in_at: "2026-12-10T09:00:00Z" },
    { id: "u2", email: "gone@example.test", created_at: "2026-10-01T10:00:00Z", last_sign_in_at: null },
  ];

  it("lists invited emails, joined people and joined people whose invite was revoked", () => {
    const out = buildFriends({
      invites: [{ email: "ann@example.test" }, { email: "bea@example.test" }],
      users,
      usage: [],
      retired: [],
      caps,
    });
    expect(out.rows).toEqual([
      { email: "ann@example.test", status: "joined", invited: true, joinedAt: "2026-11-01T10:00:00Z", lastSignInAt: "2026-12-10T09:00:00Z", userId: "u1" },
      { email: "bea@example.test", status: "invited", invited: true, joinedAt: null, lastSignInAt: null, userId: null },
      { email: "gone@example.test", status: "revoked", invited: false, joinedAt: "2026-10-01T10:00:00Z", lastSignInAt: null, userId: "u2" },
    ]);
  });

  it("adds up this month's spend per person, deleted accounts, and the total", () => {
    const out = buildFriends({
      invites: [{ email: "ann@example.test" }],
      users,
      usage: [
        { user_id: "u1", cents: 42 },
        { user_id: "u2", cents: 8 },
        { user_id: "u-missing", cents: 5 },
      ],
      retired: [{ cents: 30 }],
      caps,
    });
    expect(out.spend).toEqual([
      { email: "ann@example.test", cents: 42 },
      { email: "gone@example.test", cents: 8 },
    ]);
    expect(out.unlistedCents).toBe(5);
    expect(out.retiredCents).toBe(30);
    expect(out.totalCents).toBe(85);
    expect(out.caps).toEqual(caps);
  });

  it("shows 0 spend for a joined person with no usage row, and none for someone who has not joined", () => {
    const out = buildFriends({ invites: [{ email: "bea@example.test" }], users: users.slice(0, 1), usage: [], retired: [], caps });
    expect(out.spend).toEqual([{ email: "ann@example.test", cents: 0 }]);
    expect(out.totalCents).toBe(0);
  });

  it("treats junk cents as 0", () => {
    const out = buildFriends({ invites: [], users: users.slice(0, 1), usage: [{ user_id: "u1", cents: "x" }], retired: [{ cents: null }], caps });
    expect(out.totalCents).toBe(0);
  });
});

describe("loadFriendsPage", () => {
  it("names the missing variables, never values, and does not build a client", async () => {
    let built = false;
    const res = await loadFriendsPage({ env: { SUPABASE_URL: URL_SENTINEL }, makeClient: () => ((built = true), makeFake().client), now: NOW });
    expect(res).toEqual({ kind: "setup", missing: ["SUPABASE_SERVICE_ROLE_KEY"] });
    expect(built).toBe(false);
    const both = await loadFriendsPage({ env: {}, makeClient: () => makeFake().client, now: NOW });
    expect(both).toEqual({ kind: "setup", missing: ["SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL)", "SUPABASE_SERVICE_ROLE_KEY"] });
  });

  it("reads invites, every page of users, and this month's usage", async () => {
    const fake = makeFake({
      tables: {
        invites: [{ email: "a@x.test" }, { email: "b@x.test" }],
        ai_usage: [
          { user_id: "1", month: MONTH, cents: 10 },
          { user_id: "1", month: "2026-11", cents: 999 },
        ],
        ai_usage_retired: [{ month: MONTH, cents: 3 }, { month: "2026-11", cents: 77 }],
      },
      users: [
        { id: "1", email: "a@x.test", created_at: "2026-11-01T00:00:00Z" },
        { id: "2", email: "b@x.test" },
        { id: "3", email: "c@x.test" },
      ],
    });
    const res = await loadFriendsPage({ env: ENV, makeClient: () => fake.client, now: NOW, capsEnv: { AI_CAP_PER_USER_CENTS: "100" } });
    expect(res.kind).toBe("ok");
    if (res.kind !== "ok") return;
    expect(res.month).toBe(MONTH);
    expect(res.data.rows.map((r) => [r.email, r.status])).toEqual([
      ["a@x.test", "joined"],
      ["b@x.test", "joined"],
      ["c@x.test", "revoked"],
    ]);
    expect(res.data.totalCents).toBe(13);
    expect(res.data.caps).toEqual({ perUser: { kind: "cents", cents: 100 }, ceiling: { kind: "missing" } });
    expect(fake.calls.filter((c) => c.startsWith("listUsers"))).toEqual(["listUsers:1", "listUsers:2", "listUsers:3"]);
  });

  for (const [failOn, step] of [
    ["select:invites", "read invites"],
    ["listUsers", "list auth users"],
    ["select:ai_usage", "read ai usage"],
    ["select:ai_usage_retired", "read retired ai usage"],
  ] as const) {
    it(`reports only the step name when ${failOn} fails, never an empty list`, async () => {
      const res = await loadFriendsPage({ env: ENV, makeClient: () => makeFake({ failOn }).client, now: NOW });
      expect(res).toEqual({ kind: "error", step });
      expect(JSON.stringify(res)).not.toContain(KEY);
      expect(JSON.stringify(res)).not.toContain(URL_SENTINEL);
    });
  }

  it("reports a thrown call or a client that cannot be built as a step, without the error text", async () => {
    const thrown = await loadFriendsPage({ env: ENV, makeClient: () => makeFake({ throwOn: "select:invites" }).client, now: NOW });
    expect(thrown).toEqual({ kind: "error", step: "read invites" });
    const noClient = await loadFriendsPage({
      env: ENV,
      makeClient: () => {
        throw new Error(`cannot ${KEY}`);
      },
      now: NOW,
    });
    expect(noClient).toEqual({ kind: "error", step: "connect" });
  });
});

describe("addInvite", () => {
  it("rejects an invalid email without touching the database", async () => {
    const fake = makeFake();
    expect(await addInvite(fake.client, "not an email", "the hub's sign-in page")).toEqual({ ok: false, message: "Give a valid email address." });
    expect(fake.calls).toEqual([]);
  });

  it("normalizes the email, adds it and says nothing was sent", async () => {
    const fake = makeFake();
    const res = await addInvite(fake.client, "  Dee@Example.TEST ", "https://hub.example.test/sign-in");
    expect(res).toEqual({
      ok: true,
      message: "Added. Nothing was sent: tell dee@example.test yourself that they can sign in at https://hub.example.test/sign-in.",
    });
    expect(fake.tables.invites).toEqual([{ email: "dee@example.test" }]);
  });

  it("is a no-op with a plain message when already invited", async () => {
    const fake = makeFake({ tables: { invites: [{ email: "dee@example.test" }] } });
    const res = await addInvite(fake.client, "dee@example.test", "the hub's sign-in page");
    expect(res).toEqual({ ok: true, message: "dee@example.test is already invited. No change." });
    expect(fake.calls).not.toContain("insert:invites");
  });

  it("says it could not save, without error text, when a step fails", async () => {
    for (const failOn of ["select:invites", "insert:invites"]) {
      const res = await addInvite(makeFake({ failOn }).client, "dee@example.test", "x");
      expect(res.ok).toBe(false);
      expect(res.message).toBe("Couldn't add the invite just now. Nothing was sent. Try again.");
    }
  });
});

describe("revokeInvite", () => {
  it("rejects an invalid email without touching the database", async () => {
    const fake = makeFake();
    expect((await revokeInvite(fake.client, "")).ok).toBe(false);
    expect(fake.calls).toEqual([]);
  });

  it("removes only the invite, never the account, and says they can no longer sign in", async () => {
    const fake = makeFake({ tables: { invites: [{ email: "dee@example.test" }, { email: "eve@example.test" }] } });
    const res = await revokeInvite(fake.client, "DEE@example.test");
    expect(res).toEqual({
      ok: true,
      message: "Removed the invite for dee@example.test. They can no longer sign in to the hub, but they keep their account and data. Nothing was sent.",
    });
    expect(fake.tables.invites).toEqual([{ email: "eve@example.test" }]);
    expect(fake.calls).toEqual(["select:invites", "select:invites:email", "delete:invites:dee@example.test"]);
  });

  it("claims no removal when there was no invite (a stale tab, or the CLI got there first)", async () => {
    const fake = makeFake({ tables: { invites: [{ email: "eve@example.test" }] } });
    const res = await revokeInvite(fake.client, "dee@example.test");
    expect(res).toEqual({ ok: true, message: "There was no invite for dee@example.test. No change." });
    expect(fake.calls.some((c) => c.startsWith("delete:"))).toBe(false);
  });

  it("says it could not remove the invite when a step fails", async () => {
    const tables = { invites: [{ email: "dee@example.test" }] };
    for (const failOn of ["select:invites", "delete:invites"]) {
      const res = await revokeInvite(makeFake({ tables, failOn }).client, "dee@example.test");
      expect(res, failOn).toEqual({ ok: false, message: "Couldn't remove the invite just now. Try again." });
    }
  });
});
