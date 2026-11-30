import { beforeEach, describe, expect, it } from "vitest";
import * as admin from "./hosted-admin";
import { run, readEnv, USER_DATA_TABLES, type AdminClient, type Deps } from "./hosted-admin";

const KEY = "sentinel-service-role-key-123";
const URL_SENTINEL = "https://sentinel-project-ref.example.test";

type Row = Record<string, unknown>;
type Res = { data: Row[] | null; error: { message: string } | null };

function makeFake(opts: { users?: { id: string; email: string }[]; failOn?: string; failCode?: string; perPageCap?: number } = {}) {
  const tables: Record<string, Row[]> = { invites: [], audit_log: [], ai_usage: [], profiles: [], pipeline_items: [], chats: [], job_notes: [], follow_up_drafts: [], voice_samples: [], cover_letters: [], mock_interviews: [], voice_settings: [], ai_usage_retired: [] };
  const users = [...(opts.users ?? [])];
  const calls: string[] = [];
  const fail = (key: string) => (opts.failOn === key ? { message: `boom ${KEY} ${URL_SENTINEL}`, ...(opts.failCode ? { code: opts.failCode } : {}) } : null);
  const client: AdminClient = {
    from(table) {
      return {
        select() {
          const p = Promise.resolve<Res>({ data: [...(tables[table] ?? [])], error: fail(`select:${table}`) });
          return Object.assign(p, {
            eq(col: string, val: unknown) {
              return Promise.resolve<Res>({ data: (tables[table] ?? []).filter((r) => r[col] === val), error: fail(`select:${table}`) });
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
              calls.push(`delete:${table}`);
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
        listUsers({ page, perPage }: { page: number; perPage: number }) {
          const per = Math.min(perPage, opts.perPageCap ?? perPage);
          const slice = users.slice((page - 1) * per, page * per);
          return Promise.resolve({ data: { users: slice }, error: fail("listUsers") });
        },
        deleteUser(id: string) {
          calls.push("auth.deleteUser");
          const error = fail("auth.deleteUser");
          if (!error) users.splice(0, users.length, ...users.filter((u) => u.id !== id));
          return Promise.resolve({ error });
        },
      },
    },
  };
  return { client, tables, users, calls };
}

let outLines: string[];
let errLines: string[];
function deps(client: AdminClient, answer = "", now = new Date("2026-11-23T10:00:00Z")): Deps {
  return { client, out: (l) => outLines.push(l), err: (l) => errLines.push(l), confirm: async () => answer, now: () => now };
}
const all = () => [...outLines, ...errLines].join("\n");

beforeEach(() => {
  outLines = [];
  errLines = [];
});

describe("invite / revoke", () => {
  it("lowercases and trims, is idempotent, and reminds nothing was sent", async () => {
    const f = makeFake();
    expect(await run(["invite", "  Friend@Example.COM "], deps(f.client))).toBe(0);
    expect(f.tables.invites).toEqual([expect.objectContaining({ email: "friend@example.com" })]);
    expect(all()).toContain("Nothing was sent. Tell your friend yourself.");
    outLines = [];
    expect(await run(["invite", "friend@example.com"], deps(f.client))).toBe(0);
    expect(f.tables.invites).toHaveLength(1);
    expect(all()).toMatch(/already invited/i);
  });

  it("rejects a malformed email without writing", async () => {
    const f = makeFake();
    expect(await run(["invite", "not-an-email"], deps(f.client))).not.toBe(0);
    expect(f.tables.invites).toHaveLength(0);
  });

  it("revoke removes the invite and reminds nothing was sent", async () => {
    const f = makeFake();
    f.tables.invites.push({ email: "a@b.co" });
    expect(await run(["revoke", " A@B.co"], deps(f.client))).toBe(0);
    expect(f.tables.invites).toHaveLength(0);
    expect(all()).toContain("Nothing was sent. Tell your friend yourself.");
  });
});

describe("list and usage", () => {
  it("list shows emails and whether each signed up, nothing else", async () => {
    const f = makeFake({ users: [{ id: "u1", email: "Joined@x.co" }] });
    f.tables.invites.push({ email: "joined@x.co", created_at: "2026-01-01" }, { email: "waiting@x.co", created_at: "2026-01-02" });
    await run(["list"], deps(f.client));
    expect(outLines.join("\n")).toMatch(/joined@x\.co.*signed up/);
    expect(outLines.join("\n")).toMatch(/waiting@x\.co.*not yet/);
    expect(all()).not.toContain("u1");
    expect(all()).not.toContain("2026-01-01");
  });

  it("usage totals the current UTC month only", async () => {
    const f = makeFake({ users: [{ id: "u1", email: "a@x.co" }, { id: "u2", email: "b@x.co" }] });
    f.tables.ai_usage.push(
      { user_id: "u1", month: "2026-11", cents: 120 },
      { user_id: "u2", month: "2026-11", cents: 30 },
      { user_id: "u1", month: "2026-10", cents: 999 },
    );
    await run(["usage"], deps(f.client, "", new Date("2026-11-30T23:59:00Z")));
    const text = outLines.join("\n");
    expect(text).toMatch(/a@x\.co.*120/);
    expect(text).toMatch(/b@x\.co.*30/);
    expect(text).toMatch(/total.*150/i);
    expect(text).not.toContain("999");
    expect(text).not.toContain("deleted accounts");
  });

  it("usage adds this month's spend from deleted accounts to the total", async () => {
    const f = makeFake({ users: [{ id: "u1", email: "a@x.co" }] });
    f.tables.ai_usage.push({ user_id: "u1", month: "2026-11", cents: 120 });
    f.tables.ai_usage_retired.push({ month: "2026-11", cents: 45 }, { month: "2026-10", cents: 700 });
    await run(["usage"], deps(f.client, "", new Date("2026-11-30T23:59:00Z")));
    const text = outLines.join("\n");
    expect(text).toMatch(/deleted accounts.*45/);
    expect(text).toMatch(/total.*165/i);
    expect(text).not.toContain("700");
  });
});

describe("delete-user", () => {
  const setup = () => {
    const f = makeFake({ users: [{ id: "u1", email: "Gone@x.co" }, { id: "u2", email: "stay@x.co" }] });
    for (const t of [...USER_DATA_TABLES, "ai_usage"]) f.tables[t] = [{ user_id: "u1" }, { user_id: "u2" }];
    f.tables.invites.push({ email: "gone@x.co" }, { email: "stay@x.co" });
    return f;
  };

  it("changes nothing on a wrong confirmation", async () => {
    const f = setup();
    expect(await run(["delete-user", "gone@x.co"], deps(f.client, "nope"))).not.toBe(0);
    expect(f.calls).toEqual([]);
    expect(f.users).toHaveLength(2);
    expect(f.tables.audit_log).toHaveLength(0);
  });

  it("changes nothing when the user is not found", async () => {
    const f = setup();
    await run(["delete-user", "ghost@x.co"], deps(f.client, "ghost@x.co"));
    expect(f.calls).toEqual([]);
    expect(all()).toMatch(/not found/i);
  });

  it("finds the user on a later page, case-insensitively", async () => {
    const f = makeFake({ users: [{ id: "u0", email: "a@x.co" }, { id: "u1", email: "Gone@x.co" }], perPageCap: 1 });
    f.tables.invites.push({ email: "gone@x.co" });
    expect(await run(["delete-user", "gone@x.co"], deps(f.client, "gone@x.co"))).toBe(0);
    expect(f.users.map((u) => u.id)).toEqual(["u0"]);
  });

  it("on exact confirmation removes data, invite and auth user, and writes one id-only audit row", async () => {
    const f = setup();
    expect(await run(["delete-user", "gone@x.co"], deps(f.client, "gone@x.co"))).toBe(0);
    for (const t of [...USER_DATA_TABLES, "ai_usage"]) expect(f.tables[t]).toEqual([{ user_id: "u2" }]);
    expect(f.tables.invites).toEqual([{ email: "stay@x.co" }]);
    expect(f.users.map((u) => u.id)).toEqual(["u2"]);
    expect(f.tables.audit_log).toEqual([{ action: "delete-user", subject_id: "u1" }]);
    expect(f.calls.indexOf("auth.deleteUser")).toBeLessThan(f.calls.indexOf("insert:audit_log"));
  });

  it("a failing step stops, names the step, and writes no audit row", async () => {
    const f = makeFake({ users: [{ id: "u1", email: "gone@x.co" }], failOn: "delete:chats" });
    for (const t of USER_DATA_TABLES) f.tables[t] = [{ user_id: "u1" }];
    expect(await run(["delete-user", "gone@x.co"], deps(f.client, "gone@x.co"))).not.toBe(0);
    expect(errLines.join("\n")).toMatch(/chats/);
    expect(f.calls).not.toContain("auth.deleteUser");
    expect(f.tables.audit_log).toHaveLength(0);
    expect(all()).not.toContain(KEY);
    expect(all()).not.toContain(URL_SENTINEL);
  });

  it("has no missing-table tolerance left", () => {
    expect("NOT_YET_CREATED_TABLES" in admin).toBe(false);
    expect(USER_DATA_TABLES).toEqual(["profiles", "pipeline_items", "chats", "job_notes", "follow_up_drafts", "voice_samples", "cover_letters", "mock_interviews", "voice_settings"]);
  });

  it("a missing table (PGRST205 or 42P01) on any user-data table or ai_usage now fails the command loudly", async () => {
    for (const code of ["PGRST205", "42P01"]) {
      for (const table of [...USER_DATA_TABLES, "ai_usage"]) {
        const f = makeFake({ users: [{ id: "u1", email: "gone@x.co" }], failOn: `delete:${table}`, failCode: code });
        f.tables.invites.push({ email: "gone@x.co" });
        outLines = [];
        errLines = [];
        expect(await run(["delete-user", "gone@x.co"], deps(f.client, "gone@x.co")), `${table} ${code}`).not.toBe(0);
        const msg = errLines.join("\n");
        expect(msg).toContain(`Failed at step: delete rows from ${table}`);
        expect(msg).toContain("Completed before the failure:");
        expect(msg).toContain("Safe to re-run");
        expect(f.calls).not.toContain("auth.deleteUser");
        expect(f.tables.audit_log).toHaveLength(0);
        expect(f.users).toHaveLength(1);
      }
    }
  });

  it("any error on any user-data table stops with the completed steps listed", async () => {
    const cases: [string, string | undefined][] = [["delete:job_notes", undefined], ["delete:job_notes", "42501"], ["delete:follow_up_drafts", "PGRST205"], ["delete:cover_letters", "PGRST205"], ["delete:mock_interviews", "PGRST205"], ["delete:chats", "PGRST205"], ["delete:ai_usage", "42P01"]];
    for (const [failOn, failCode] of cases) {
      const f = makeFake({ users: [{ id: "u1", email: "gone@x.co" }], failOn, failCode });
      outLines = [];
      errLines = [];
      expect(await run(["delete-user", "gone@x.co"], deps(f.client, "gone@x.co")), `${failOn} ${failCode}`).not.toBe(0);
      const msg = errLines.join("\n");
      expect(msg).toContain(`Failed at step: delete rows from ${failOn.slice(7)}`);
      expect(msg).toContain("Completed before the failure:");
      expect(msg).toContain("remove invite");
      expect(f.calls).not.toContain("auth.deleteUser");
      expect(f.tables.audit_log).toHaveLength(0);
    }
  });

  it("still requires the typed confirmation before any delete", async () => {
    const f = makeFake({ users: [{ id: "u1", email: "gone@x.co" }], failOn: "delete:job_notes", failCode: "PGRST205" });
    expect(await run(["delete-user", "gone@x.co"], deps(f.client, "wrong"))).not.toBe(0);
    expect(f.calls).toEqual([]);
  });

  it("auth delete fails: lists completed steps, says safe to re-run, and a re-run completes with one audit row", async () => {
    const f = makeFake({ users: [{ id: "u1", email: "gone@x.co" }], failOn: "auth.deleteUser" });
    f.tables.invites.push({ email: "gone@x.co" });
    for (const t of [...USER_DATA_TABLES, "ai_usage"]) f.tables[t] = [{ user_id: "u1" }];
    expect(await run(["delete-user", "gone@x.co"], deps(f.client, "gone@x.co"))).not.toBe(0);
    const msg = errLines.join("\n");
    expect(msg).toMatch(/Failed at step: delete auth user/);
    expect(msg).toContain("remove invite");
    expect(msg).toContain("delete rows from chats");
    expect(msg).toContain("delete rows from ai_usage");
    expect(msg).toMatch(/Safe to re-run: delete-user/);
    expect(f.tables.audit_log).toHaveLength(0);
    expect(f.tables.invites).toHaveLength(0);
    expect(f.users).toHaveLength(1);

    const retry = makeFake({ users: [{ id: "u1", email: "gone@x.co" }] });
    expect(await run(["delete-user", "gone@x.co"], deps(retry.client, "gone@x.co"))).toBe(0);
    expect(retry.users).toHaveLength(0);
    expect(retry.tables.audit_log).toEqual([{ action: "delete-user", subject_id: "u1" }]);
  });

  it("audit insert fails after auth delete: says already deleted, do not re-run; a re-run finds nothing", async () => {
    const f = makeFake({ users: [{ id: "u1", email: "gone@x.co" }], failOn: "insert:audit_log" });
    expect(await run(["delete-user", "gone@x.co"], deps(f.client, "gone@x.co"))).not.toBe(0);
    const msg = errLines.join("\n");
    expect(msg).toMatch(/Failed at step: write audit log/);
    expect(msg).toContain("delete auth user");
    expect(msg).toMatch(/already deleted\. Do NOT re-run/);
    expect(f.users).toHaveLength(0);
    f.calls.length = 0;
    outLines = [];
    await run(["delete-user", "gone@x.co"], deps(f.client, "gone@x.co"));
    expect(all()).toMatch(/not found/i);
    expect(f.calls).toEqual([]);
  });

  it("matches the exact email only: similar addresses are untouched", async () => {
    const f = makeFake({ users: [{ id: "u1", email: "gone@x.com" }, { id: "u2", email: "xgone@x.com" }, { id: "u3", email: "gone@x.co" }] });
    for (const t of USER_DATA_TABLES) f.tables[t] = [{ user_id: "u1" }, { user_id: "u2" }, { user_id: "u3" }];
    expect(await run(["delete-user", "gone@x.com"], deps(f.client, "gone@x.com"))).toBe(0);
    expect(f.users.map((u) => u.id)).toEqual(["u2", "u3"]);
    for (const t of USER_DATA_TABLES) expect(f.tables[t]).toEqual([{ user_id: "u2" }, { user_id: "u3" }]);
    expect(f.tables.audit_log).toEqual([{ action: "delete-user", subject_id: "u1" }]);
  });
});

describe("secrets", () => {
  it("readEnv names missing variables only and never echoes values", () => {
    const r = readEnv({ SUPABASE_URL: URL_SENTINEL });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain("SUPABASE_SERVICE_ROLE_KEY");
      expect(r.message).not.toContain(URL_SENTINEL);
    }
    expect(readEnv({ SUPABASE_URL: URL_SENTINEL, SUPABASE_SERVICE_ROLE_KEY: KEY }).ok).toBe(true);
  });

  it("readEnv falls back to NEXT_PUBLIC_SUPABASE_URL, prefers SUPABASE_URL, and names both when neither is set", () => {
    const fb = readEnv({ NEXT_PUBLIC_SUPABASE_URL: URL_SENTINEL, SUPABASE_SERVICE_ROLE_KEY: KEY });
    expect(fb).toEqual({ ok: true, url: URL_SENTINEL, key: KEY });
    const pref = readEnv({ SUPABASE_URL: "https://a.example.test", NEXT_PUBLIC_SUPABASE_URL: URL_SENTINEL, SUPABASE_SERVICE_ROLE_KEY: KEY });
    expect(pref.ok && pref.url).toBe("https://a.example.test");
    const none = readEnv({ SUPABASE_SERVICE_ROLE_KEY: KEY });
    expect(none.ok).toBe(false);
    if (!none.ok) {
      expect(none.message).toContain("NEXT_PUBLIC_SUPABASE_URL");
      expect(none.message).not.toContain(KEY);
    }
  });

  it("output never contains the key or URL even when queries fail", async () => {
    const f = makeFake({ failOn: "select:invites" });
    expect(await run(["list"], deps(f.client))).not.toBe(0);
    expect(all()).not.toContain(KEY);
    expect(all()).not.toContain(URL_SENTINEL);
  });

  it("unknown command prints usage and exits non-zero", async () => {
    const f = makeFake();
    expect(await run(["frobnicate"], deps(f.client))).not.toBe(0);
    expect(all()).toMatch(/usage/i);
  });
});
