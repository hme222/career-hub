import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Integration tests for supabase/migrations/0001_hosted.sql against the hosted project.
 * Run with `npm run test:rls`. Creates two throwaway users (invited first), touches only
 * rows it creates, and removes everything in afterAll. Credentials come from process env only.
 */

if (process.env.RLS_TEST_CONFIRM !== "yes") {
  throw new Error("Refusing to run: these tests create and delete users in a real Supabase project. Use `npm run test:rls`, which sets RLS_TEST_CONFIRM=yes.");
}
const URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!URL) throw new Error("Refusing to run: NEXT_PUBLIC_SUPABASE_URL is not set. Put it in .env.local.");
if (!ANON || !SERVICE) throw new Error("Refusing to run: NEXT_PUBLIC_SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY must be set in .env.local.");

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL, SERVICE, opts);
const anon = (): SupabaseClient => createClient(URL, ANON, opts);

const run = randomBytes(5).toString("hex");
const emailOf = (tag: string) => `rls-${tag}-${run}@example.test`;
const password = () => randomBytes(24).toString("base64url");
const month = new Date().toISOString().slice(0, 7);

type Actor = { email: string; id: string; client: SupabaseClient };
const invitedEmails: string[] = [];
const userIds: string[] = [];
let A: Actor;
let B: Actor;

async function makeActor(tag: string): Promise<Actor> {
  const email = emailOf(tag);
  const pw = password();
  invitedEmails.push(email);
  const inv = await admin.from("invites").insert({ email });
  if (inv.error) throw new Error(`invite insert failed: ${inv.error.message}`);
  const created = await admin.auth.admin.createUser({ email, password: pw, email_confirm: true });
  if (created.error || !created.data.user) throw new Error(`createUser failed: ${created.error?.message}`);
  userIds.push(created.data.user.id);
  const client = anon();
  const signed = await client.auth.signInWithPassword({ email, password: pw });
  if (signed.error) throw new Error(`sign-in failed: ${signed.error.message}`);
  return { email, id: created.data.user.id, client };
}

const job = (user_id: string, key: string) => ({
  user_id,
  job_key: key,
  title: "Product Designer",
  company: "Example Co",
  employer_domain: "example.test",
  posting_url: `https://example.test/jobs/${key}`,
  source: "manual",
  stage: "saved",
});

async function usageCents(userId: string): Promise<number> {
  const { data, error } = await admin.from("ai_usage").select("cents").eq("user_id", userId).eq("month", month);
  if (error) throw new Error(error.message);
  return data?.[0]?.cents ?? 0;
}
const resetUsage = async (userId: string) => {
  await admin.from("ai_usage").delete().eq("user_id", userId);
};

beforeAll(async () => {
  A = await makeActor("a");
  B = await makeActor("b");
});

afterAll(async () => {
  for (const id of userIds) await admin.from("ai_usage").delete().eq("user_id", id);
  for (const id of userIds) {
    await admin.from("profiles").delete().eq("user_id", id);
    await admin.from("pipeline_items").delete().eq("user_id", id);
    await admin.from("chats").delete().eq("user_id", id);
  }
  for (const id of userIds) await admin.auth.admin.deleteUser(id);
  for (const email of invitedEmails) await admin.from("invites").delete().eq("email", email);
});

describe("friend tables are isolated per user", () => {
  let bPipelineId: number;
  let bChatId: string;

  beforeAll(async () => {
    const p = await admin.from("profiles").insert({ user_id: B.id, data: { name: "B" } });
    expect(p.error).toBeNull();
    const j = await admin.from("pipeline_items").insert(job(B.id, "b-1")).select("id").single();
    expect(j.error).toBeNull();
    bPipelineId = j.data!.id;
    bChatId = randomUUID();
    const c = await admin.from("chats").insert({ id: bChatId, user_id: B.id, title: "B chat", turns: [] });
    expect(c.error).toBeNull();
  });

  it("A can read and write own rows", async () => {
    expect((await A.client.from("profiles").insert({ user_id: A.id, data: { name: "A" } })).error).toBeNull();
    expect((await A.client.from("pipeline_items").insert(job(A.id, "a-1"))).error).toBeNull();
    expect((await A.client.from("chats").insert({ user_id: A.id, title: "A chat", turns: [] })).error).toBeNull();
    expect((await A.client.from("profiles").select("user_id")).data).toEqual([{ user_id: A.id }]);
    expect((await A.client.from("pipeline_items").select("job_key")).data).toEqual([{ job_key: "a-1" }]);
    expect((await A.client.from("chats").select("title")).data).toEqual([{ title: "A chat" }]);
  });

  it("A cannot select B's rows", async () => {
    for (const t of ["profiles", "pipeline_items", "chats"]) {
      const { data, error } = await A.client.from(t).select("user_id").eq("user_id", B.id);
      expect(error).toBeNull();
      expect(data).toEqual([]);
    }
  });

  it("A cannot update B's rows", async () => {
    const u1 = await A.client.from("profiles").update({ data: { name: "hacked" } }).eq("user_id", B.id).select();
    const u2 = await A.client.from("pipeline_items").update({ title: "hacked" }).eq("id", bPipelineId).select();
    const u3 = await A.client.from("chats").update({ title: "hacked" }).eq("id", bChatId).select();
    for (const u of [u1, u2, u3]) expect(u.data ?? []).toEqual([]);
    const chat = await admin.from("chats").select("title").eq("id", bChatId).single();
    expect(chat.data?.title).toBe("B chat");
    const still = await admin.from("pipeline_items").select("title").eq("id", bPipelineId).single();
    expect(still.data?.title).toBe("Product Designer");
    const prof = await admin.from("profiles").select("data").eq("user_id", B.id).single();
    expect(prof.data?.data).toEqual({ name: "B" });
  });

  it("A cannot delete B's rows", async () => {
    await A.client.from("profiles").delete().eq("user_id", B.id);
    await A.client.from("pipeline_items").delete().eq("id", bPipelineId);
    await A.client.from("chats").delete().eq("id", bChatId);
    expect((await admin.from("profiles").select("user_id").eq("user_id", B.id)).data).toHaveLength(1);
    expect((await admin.from("pipeline_items").select("id").eq("id", bPipelineId)).data).toHaveLength(1);
    expect((await admin.from("chats").select("id").eq("id", bChatId)).data).toHaveLength(1);
  });

  it("A cannot insert a row with B's user_id", async () => {
    expect((await A.client.from("profiles").insert({ user_id: B.id, data: {} })).error).not.toBeNull();
    expect((await A.client.from("pipeline_items").insert(job(B.id, "x-1"))).error).not.toBeNull();
    expect((await A.client.from("chats").insert({ user_id: B.id, title: "x", turns: [] })).error).not.toBeNull();
  });

  it("A cannot move own row to B's user_id", async () => {
    const r = await A.client.from("pipeline_items").update({ user_id: B.id }).eq("job_key", "a-1").select();
    expect(r.error).not.toBeNull();
  });

  it("pipeline_items enforces unique(user_id, job_key)", async () => {
    const dup = await A.client.from("pipeline_items").insert(job(A.id, "a-1"));
    expect(dup.error).not.toBeNull();
  });
});

describe("locked tables", () => {
  it("authenticated users cannot touch invites or audit_log", async () => {
    for (const t of ["invites", "audit_log"]) {
      const sel = await A.client.from(t).select("*");
      expect(sel.error !== null || (sel.data ?? []).length === 0).toBe(true);
    }
    expect((await A.client.from("invites").insert({ email: emailOf("evil") })).error).not.toBeNull();
    expect((await A.client.from("audit_log").insert({ action: "x", subject_id: "y" })).error).not.toBeNull();
    await A.client.from("invites").delete().eq("email", B.email);
    expect((await admin.from("invites").select("email").eq("email", B.email)).data).toHaveLength(1);
  });

  it("A cannot write ai_usage directly", async () => {
    expect((await A.client.from("ai_usage").insert({ user_id: A.id, month, cents: 0 })).error).not.toBeNull();
    await resetUsage(A.id);
    await admin.from("ai_usage").insert({ user_id: A.id, month, cents: 7 });
    const upd = await A.client.from("ai_usage").update({ cents: 0 }).eq("user_id", A.id).select();
    expect(upd.data ?? []).toEqual([]);
    await A.client.from("ai_usage").delete().eq("user_id", A.id);
    expect(await usageCents(A.id)).toBe(7);
    await resetUsage(A.id);
  });

  it("A can read only own ai_usage row", async () => {
    await resetUsage(A.id);
    await resetUsage(B.id);
    await admin.from("ai_usage").insert([
      { user_id: A.id, month, cents: 3 },
      { user_id: B.id, month, cents: 4 },
    ]);
    const { data } = await A.client.from("ai_usage").select("user_id, cents");
    expect(data).toEqual([{ user_id: A.id, cents: 3 }]);
    await resetUsage(A.id);
    await resetUsage(B.id);
  });
});

describe("anon has no access", () => {
  it("anon is denied select, insert, update and delete on every table (42501)", async () => {
    const c = anon();
    const ghost = randomUUID();
    // Valid payloads and filters on columns that exist, so a schema-shape error (PGRST204) cannot
    // stand in for a permission check. With all privileges revoked from anon, PostgREST answers
    // Postgres error 42501 (permission denied for table ...) for each verb.
    const cases: { table: string; row: Record<string, unknown>; patch: Record<string, unknown>; col: string; val: unknown }[] = [
      { table: "profiles", row: { user_id: ghost, data: {} }, patch: { data: { x: 1 } }, col: "user_id", val: ghost },
      { table: "pipeline_items", row: job(ghost, "anon-1"), patch: { title: "x" }, col: "job_key", val: "anon-1" },
      { table: "chats", row: { user_id: ghost, title: "x", turns: [] }, patch: { title: "y" }, col: "user_id", val: ghost },
      { table: "invites", row: { email: emailOf("anon") }, patch: { email: emailOf("anon2") }, col: "email", val: emailOf("anon") },
      { table: "audit_log", row: { action: "anon-test", subject_id: "x" }, patch: { action: "y" }, col: "action", val: "anon-test" },
      { table: "ai_usage", row: { user_id: ghost, month, cents: 0 }, patch: { cents: 1 }, col: "user_id", val: ghost },
    ];
    for (const k of cases) {
      const sel = await c.from(k.table).select("*");
      expect(sel.error?.code, `${k.table} select`).toBe("42501");
      const ins = await c.from(k.table).insert(k.row);
      expect(ins.error?.code, `${k.table} insert`).toBe("42501");
      const upd = await c.from(k.table).update(k.patch).eq(k.col, k.val as string).select();
      expect(upd.error?.code, `${k.table} update`).toBe("42501");
      const del = await c.from(k.table).delete().eq(k.col, k.val as string).select();
      expect(del.error?.code, `${k.table} delete`).toBe("42501");
    }
    // The rows created for this run must all still be there.
    expect((await admin.from("invites").select("email").in("email", invitedEmails)).data).toHaveLength(invitedEmails.length);
  });

  it("anon cannot call is_invited", async () => {
    expect((await anon().rpc("is_invited")).error?.code).toBe("42501");
  });
});

describe("invite gate", () => {
  it("sign-up with an email not in invites is rejected by the invite trigger", async () => {
    const email = emailOf("uninvited");
    const res = await anon().auth.signUp({ email, password: password() });
    if (res.data?.user?.id) userIds.push(res.data.user.id);
    expect(res.error).not.toBeNull();
    expect(res.data?.user ?? null).toBeNull();
    // The exact error shape can vary across GoTrue versions, so assert what it is NOT: not a
    // validation, rate-limit or sign-ups-disabled error. A trigger failure comes back as a
    // server-side error ("Database error saving new user", status 500).
    const e = res.error as { status?: number; code?: string; message?: string };
    expect(e.status === 400 || e.status === 422 || e.status === 429).toBe(false);
    expect(["signup_disabled", "email_provider_disabled", "over_request_rate_limit", "over_email_send_rate_limit", "weak_password", "validation_failed"]).not.toContain(e.code);
    expect(e.status === 500 || /database error/i.test(e.message ?? "")).toBe(true);
    // And no auth user exists for that email.
    const list = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    expect((list.data?.users ?? []).some((u) => u.email === email)).toBe(false);
  });

  it("invites rejects a mixed-case email (stored lower-cased)", async () => {
    const email = emailOf("mixed").toUpperCase();
    const res = await admin.from("invites").insert({ email });
    if (!res.error) await admin.from("invites").delete().eq("email", email);
    expect(res.error).not.toBeNull();
  });
  // Note: the trigger's lower(new.email) comparison is covered by inspection only. GoTrue
  // lower-cases emails before insert, so a mixed-case sign-up cannot reach the trigger as such.

  it("is_invited is true while the invite exists and false after it is removed", async () => {
    expect((await A.client.rpc("is_invited")).data).toBe(true);
    await admin.from("invites").delete().eq("email", A.email);
    expect((await A.client.rpc("is_invited")).data).toBe(false);
    expect((await admin.from("invites").insert({ email: A.email })).error).toBeNull();
    expect((await A.client.rpc("is_invited")).data).toBe(true);
  });
});

describe("usage functions are server-only", () => {
  it("authenticated users and anon cannot execute them (42501) and usage is untouched", async () => {
    await resetUsage(A.id);
    expect((await admin.from("ai_usage").insert({ user_id: A.id, month, cents: 42 })).error).toBeNull();
    for (const c of [A.client, anon()]) {
      const r = await c.rpc("reserve_ai_usage", { p_user_id: A.id, est_cents: 0, per_user_cap: 1, ceiling: 2147483647 });
      expect(r.error?.code).toBe("42501");
      expect(r.data ?? null).toBeNull();
      const s = await c.rpc("settle_ai_usage", { p_user_id: A.id, reserved: 2147483647, actual: 0 });
      expect(s.error?.code).toBe("42501");
    }
    expect(await usageCents(A.id)).toBe(42);
    await resetUsage(A.id);
  });
});

describe("reserve_ai_usage and settle_ai_usage", () => {
  // Server-only functions: called with the service-role client, naming the test user.
  const reserve = (who: Actor, est: number, cap: number, ceiling: number) =>
    admin.rpc("reserve_ai_usage", { p_user_id: who.id, est_cents: est, per_user_cap: cap, ceiling });
  const settle = (who: Actor, reserved: number, actual: number) =>
    admin.rpc("settle_ai_usage", { p_user_id: who.id, reserved, actual });

  it("grants within cap, refuses past the per-user cap", async () => {
    await resetUsage(A.id);
    expect((await reserve(A, 10, 100, 1_000_000)).data).toBe(true);
    expect(await usageCents(A.id)).toBe(10);
    expect((await reserve(A, 95, 100, 1_000_000)).data).toBe(false);
    expect(await usageCents(A.id)).toBe(10);
    expect((await reserve(A, 90, 100, 1_000_000)).data).toBe(true);
    expect(await usageCents(A.id)).toBe(100);
  });

  it("refuses when the all-user ceiling would be exceeded", async () => {
    await resetUsage(A.id);
    await resetUsage(B.id);
    expect((await reserve(A, 10, 100, 1_000_000)).data).toBe(true);
    const total = await admin.from("ai_usage").select("cents").eq("month", month);
    const sum = (total.data ?? []).reduce((n, r) => n + r.cents, 0);
    expect((await reserve(B, 10, 100, sum + 5)).data).toBe(false);
    expect(await usageCents(B.id)).toBe(0);
    expect((await reserve(B, 10, 100, sum + 10)).data).toBe(true);
    await resetUsage(A.id);
    await resetUsage(B.id);
  });

  it("20 concurrent reserves of 10 against cap 100 grant exactly 10", async () => {
    await resetUsage(A.id);
    const results = await Promise.all(Array.from({ length: 20 }, () => reserve(A, 10, 100, 1_000_000)));
    expect(results.filter((r) => r.data === true)).toHaveLength(10);
    expect(await usageCents(A.id)).toBe(100);
  });

  it("per_user_cap of 0 is AI off; negative inputs are refused", async () => {
    await resetUsage(A.id);
    expect((await reserve(A, 10, 0, 1_000_000)).data).toBe(false);
    expect((await reserve(A, 10, -5, 1_000_000)).data).toBe(false);
    expect((await reserve(A, -10, 100, 1_000_000)).data).toBe(false);
    expect(await usageCents(A.id)).toBe(0);
  });

  it("settle returns the unused part and can never increase usage or go negative", async () => {
    await resetUsage(A.id);
    expect((await reserve(A, 10, 100, 1_000_000)).data).toBe(true);
    expect((await settle(A, 10, 4)).error).toBeNull();
    expect(await usageCents(A.id)).toBe(4);
    await settle(A, 10, 9999);
    expect(await usageCents(A.id)).toBe(4);
    await settle(A, 10, -50);
    expect(await usageCents(A.id)).toBe(0);
    await settle(A, 10, 0);
    expect(await usageCents(A.id)).toBe(0);
    await resetUsage(A.id);
  });
});
