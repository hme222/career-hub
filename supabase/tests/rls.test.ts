import { randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MAX_CHATS, MAX_TURNS } from "../../src/lib/chats/limits";
import { addDays, STALE_DAYS } from "../../src/lib/jobs/constants";
import { supabaseStores } from "../../src/lib/stores/supabase";
import { checkRlsTarget } from "../../scripts/rls-guard";

/**
 * Integration tests for supabase/migrations/0001_hosted.sql against the hosted project.
 * Run with `npm run test:rls`. Creates two throwaway users (invited first), touches only
 * rows it creates, and removes everything in afterAll. Credentials come from process env only.
 */

if (process.env.RLS_TEST_CONFIRM !== "yes") {
  throw new Error("Refusing to run: these tests create and delete users in a real Supabase project. Use `npm run test:rls`, which sets RLS_TEST_CONFIRM=yes.");
}
// Before anything is created: only the dev project named by RLS_TEST_ALLOWED_HOST, never production.
const target = checkRlsTarget(process.env);
if (!target.ok) throw new Error(target.message);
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
/** This month's spend from deleted ai_usage rows (0009_retired_usage.sql). Every delete above adds to it. */
async function retiredCents(): Promise<number> {
  const { data, error } = await admin.from("ai_usage_retired").select("cents").eq("month", month);
  if (error) throw new Error(error.message);
  return Number(data?.[0]?.cents ?? 0);
}
/** Live usage plus retired spend: what reserve_ai_usage compares against the ceiling. */
async function monthTotal(): Promise<number> {
  const { data, error } = await admin.from("ai_usage").select("cents").eq("month", month);
  if (error) throw new Error(error.message);
  return (data ?? []).reduce((n, r) => n + r.cents, 0) + (await retiredCents());
}
// The suite's own deletes fold its test spend into the dev project's retired total; afterAll puts it back.
// null until read: if the read fails, afterAll leaves the total alone rather than overwrite real spend.
let retiredAtStart: number | null = null;

beforeAll(async () => {
  retiredAtStart = await retiredCents();
  A = await makeActor("a");
  B = await makeActor("b");
});

afterAll(async () => {
  for (const id of userIds) await admin.from("ai_usage").delete().eq("user_id", id);
  // Put the month's retired total back to what it was before the suite (0 if the suite created the row).
  if (retiredAtStart !== null) {
    const restored = await admin.from("ai_usage_retired").update({ cents: retiredAtStart }).eq("month", month);
    if (restored.error) throw new Error(`could not restore ai_usage_retired: ${restored.error.message}`);
  }
  for (const id of userIds) {
    await admin.from("profiles").delete().eq("user_id", id);
    await admin.from("pipeline_items").delete().eq("user_id", id);
    await admin.from("chats").delete().eq("user_id", id);
  }
  for (const id of userIds) await admin.auth.admin.deleteUser(id);
  for (const email of invitedEmails) await admin.from("invites").delete().eq("email", email);
  // Audit rows made by the delete_self test (matched on the throwaway users' ids).
  for (const id of userIds) await admin.from("audit_log").delete().eq("subject_id", id);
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
      expect(sel.error?.code, `${t} select`).toBe("42501");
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
      { table: "job_notes", row: { user_id: ghost, pipeline_id: 1, raw: "x", summary: "x", next_focus: "x" }, patch: { summary: "y" }, col: "user_id", val: ghost },
      { table: "follow_up_drafts", row: { user_id: ghost, pipeline_id: 1, body: "x" }, patch: { body: "y" }, col: "user_id", val: ghost },
      { table: "cover_letters", row: { user_id: ghost, pipeline_id: 1, body: "x" }, patch: { body: "y" }, col: "user_id", val: ghost },
      { table: "mock_interviews", row: { user_id: ghost, pipeline_id: 1 }, patch: { done: false }, col: "user_id", val: ghost },
      { table: "voice_samples", row: { user_id: ghost, sample: "x" }, patch: { sample: "y" }, col: "user_id", val: ghost },
      { table: "voice_settings", row: { user_id: ghost, learn_from_approved: false }, patch: { learn_from_approved: true }, col: "user_id", val: ghost },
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
    const sum = await monthTotal();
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

  it("a deleted user's spend stays in the ceiling: it moves to the month's retired total, not away", async () => {
    await resetUsage(A.id);
    await resetUsage(B.id);
    expect((await reserve(A, 30, 100, 1_000_000)).data).toBe(true);
    const before = await monthTotal();
    const retiredBefore = await retiredCents();
    await resetUsage(A.id); // the same delete the account-delete paths and the cascade perform
    expect(await usageCents(A.id)).toBe(0);
    expect(await retiredCents()).toBe(retiredBefore + 30);
    expect(await monthTotal()).toBe(before);
    // The ceiling still sees those 30 cents: B cannot spend them again.
    expect((await reserve(B, 10, 100, before + 5)).data).toBe(false);
    expect((await reserve(B, 10, 100, before + 10)).data).toBe(true);
    await resetUsage(B.id);
  });

  it("friends cannot read or change the retired totals (42501)", async () => {
    for (const c of [A.client, anon()]) {
      expect((await c.from("ai_usage_retired").select("cents")).error?.code).toBe("42501");
      expect((await c.from("ai_usage_retired").update({ cents: 0 }).eq("month", month)).error?.code).toBe("42501");
      expect((await c.from("ai_usage_retired").insert({ month: "2000-01", cents: 1 })).error?.code).toBe("42501");
    }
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

describe("supabase stores (user-scoped client)", () => {
  let C: Actor;
  let D: Actor;
  let sc: ReturnType<typeof supabaseStores>;
  let sd: ReturnType<typeof supabaseStores>;

  const posting = (n: string) => ({
    title: `Designer ${n}`,
    company: "Store Test Co",
    employerDomain: "example.test",
    postingUrl: `https://example.test/jobs/store-${n}`,
    source: "manual" as const,
    stage: "saved" as const,
  });
  const profileOf = (first: string) => ({
    identity: { firstName: first, lastName: "Tester", email: `${first}@example.test`, phone: "000", city: "Nowhere", linkedinUrl: "", portfolioUrl: "" },
    education: [],
    experience: [],
    owner: { salaryExpectation: "SECRET-SALARY", streetAddress: "SECRET-STREET" },
  });

  beforeAll(async () => {
    C = await makeActor("c");
    D = await makeActor("d");
    sc = supabaseStores(C.client);
    sd = supabaseStores(D.client);
  });

  it("profile save forces owner to {} and get round-trips; users do not see each other's", async () => {
    expect(await sc.profile.get(C.id)).toBeNull();
    await sc.profile.save(C.id, profileOf("Cee") as never);
    const got = await sc.profile.get(C.id);
    expect(got?.identity.firstName).toBe("Cee");
    expect(got?.owner).toEqual({});
    const raw = await admin.from("profiles").select("data").eq("user_id", C.id).single();
    expect(JSON.stringify(raw.data?.data)).not.toContain("SECRET");
    // saving again replaces, it does not duplicate
    await sc.profile.save(C.id, profileOf("Cee2") as never);
    expect((await sc.profile.get(C.id))?.identity.firstName).toBe("Cee2");
    expect((await admin.from("profiles").select("user_id").eq("user_id", C.id)).data).toHaveLength(1);
    expect(await sd.profile.get(D.id)).toBeNull();
    // asking for another user's id through the user-scoped client finds nothing
    expect(await sd.profile.get(C.id)).toBeNull();
  });

  it("profile save rejects an invalid profile naming fields only", async () => {
    await expect(sc.profile.save(C.id, { identity: { firstName: 5 } } as never)).rejects.toThrow(/invalid at/);
  });

  it("two users adding the same posting each get their own record", async () => {
    const a = await sc.pipeline.add(C.id, posting("same"));
    const b = await sd.pipeline.add(D.id, posting("same"));
    expect(a.id).not.toBe(b.id);
    expect(a.jobKey).toBe(b.jobKey);
    expect((await sc.pipeline.list(C.id)).map((r) => r.id)).toContain(a.id);
    expect((await sd.pipeline.list(D.id)).map((r) => r.id)).toEqual([b.id]);
  });

  it("findByKey then add yields one row, also under concurrent adds", async () => {
    const q = { company: "Store Test Co", title: "Designer once", url: "https://example.test/jobs/store-once" };
    expect(await sc.pipeline.findByKey(C.id, q)).toBeUndefined();
    const first = await sc.pipeline.add(C.id, posting("once"));
    expect((await sc.pipeline.findByKey(C.id, q))?.id).toBe(first.id);
    const again = await sc.pipeline.add(C.id, { ...posting("once"), company: "STORE TEST CO " });
    expect(again.id).toBe(first.id);
    const racers = await Promise.all([1, 2, 3, 4].map(() => sc.pipeline.add(C.id, posting("race"))));
    expect(new Set(racers.map((r) => r.id)).size).toBe(1);
    const rows = await admin.from("pipeline_items").select("id").eq("user_id", C.id).in("job_key", [first.jobKey, racers[0].jobKey]);
    expect(rows.data).toHaveLength(2);
  });

  it("update and get of another user's id fail or find nothing; the row is untouched", async () => {
    const mine = await sc.pipeline.add(C.id, posting("owned"));
    await expect(sd.pipeline.update(D.id, mine.id, { notes: "hacked" })).rejects.toThrow(new RegExp(`Job ${mine.id} not found`));
    expect(await sd.pipeline.get(D.id, mine.id)).toBeUndefined();
    // even passing the owner's user id with the wrong user's client is stopped by row level security
    expect(await sd.pipeline.get(C.id, mine.id)).toBeUndefined();
    await expect(sd.pipeline.update(C.id, mine.id, { notes: "hacked" })).rejects.toThrow(/not found/);
    expect((await sc.pipeline.get(C.id, mine.id))?.notes).toBeUndefined();
    expect(await sc.pipeline.get(C.id, 2147483000)).toBeUndefined();
  });

  it("list with no filter returns every row of the user; stage filter narrows", async () => {
    const all = await sc.pipeline.list(C.id);
    const direct = await admin.from("pipeline_items").select("id").eq("user_id", C.id);
    expect(all.map((r) => r.id).sort((x, y) => x - y)).toEqual((direct.data ?? []).map((r) => r.id).sort((x, y) => x - y));
    expect(all.length).toBeGreaterThanOrEqual(3);
    expect((await sc.pipeline.list(C.id, { stage: "applied" })).every((r) => r.stage === "applied")).toBe(true);
    expect(await sc.pipeline.list(C.id, { stage: "offer" })).toEqual([]);
  });

  it("moving to applied sets the follow-up from FOLLOW_UP_DAYS; due and stale follow the shared rules", async () => {
    const r = await sc.pipeline.add(C.id, posting("applied"));
    const u = await sc.pipeline.update(C.id, r.id, { stage: "applied", appliedOn: "2026-01-01" });
    expect(u.nextFollowUp).toBe("2026-01-11");
    expect((await sc.pipeline.dueFollowUps(C.id, "2026-01-10")).some((x) => x.id === r.id)).toBe(false);
    expect((await sc.pipeline.dueFollowUps(C.id, "2026-01-11")).some((x) => x.id === r.id)).toBe(true);
    expect((await sd.pipeline.dueFollowUps(D.id, "2026-01-11")).some((x) => x.id === r.id)).toBe(false);
    const closed = await sc.pipeline.update(C.id, r.id, { stage: "closed" });
    expect(closed.stage).toBe("closed");
    expect((await sc.pipeline.dueFollowUps(C.id, "2030-01-01")).some((x) => x.id === r.id)).toBe(false);
    // stale: the database trigger stamps updated_at with now(), so move "today" forward instead of backdating
    const s = await sc.pipeline.add(C.id, posting("stale"));
    const applied = await sc.pipeline.update(C.id, s.id, { stage: "applied", appliedOn: "2026-01-01" });
    const touched = applied.updatedAt.slice(0, 10);
    expect((await sc.pipeline.stale(C.id, addDays(touched, STALE_DAYS - 1))).some((x) => x.id === s.id)).toBe(false);
    expect((await sc.pipeline.stale(C.id, addDays(touched, STALE_DAYS))).some((x) => x.id === s.id)).toBe(true);
    expect((await sc.pipeline.stale(C.id, addDays(touched, 10), 10)).some((x) => x.id === s.id)).toBe(true);
    expect((await sd.pipeline.stale(D.id, addDays(touched, STALE_DAYS))).some((x) => x.id === s.id)).toBe(false);
  });

  it("an empty or unknown-keys-only patch returns the current row; get finds nothing for unusable ids", async () => {
    const r = await sc.pipeline.add(C.id, posting("empty-patch"));
    expect(await sc.pipeline.update(C.id, r.id, {})).toEqual(r);
    expect(await sc.pipeline.update(C.id, r.id, { bogus: "x" } as never)).toEqual(r);
    // another user's row is still reported as not found, not returned
    await expect(sd.pipeline.update(D.id, r.id, {})).rejects.toThrow(/not found/);
    for (const id of [0, -1, 1.5, Number.NaN]) expect(await sc.pipeline.get(C.id, id)).toBeUndefined();
  });

  it("validation errors name the field, never the value", async () => {
    const r = await sc.pipeline.add(C.id, posting("valid"));
    const err = await sc.pipeline.update(C.id, r.id, { appliedOn: "SECRET-not-a-date" }).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/appliedOn must be an ISO date/);
    expect((err as Error).message).not.toContain("SECRET");
  });

  it("chat append creates then extends; other users cannot see, extend or remove it", async () => {
    const turn = { question: "How is my pipeline?", lines: ["fine"], source: "local" as const };
    const id = await sc.chats.append(C.id, null, turn);
    expect(await sc.chats.append(C.id, id, turn)).toBe(id);
    const chat = await sc.chats.get(C.id, id);
    expect(chat?.turns).toHaveLength(2);
    expect(chat?.title).toBe("How is my pipeline?");
    expect((await sc.chats.list(C.id)).find((c) => c.id === id)).toMatchObject({ count: 2, claude: false });
    expect(await sd.chats.get(D.id, id)).toBeNull();
    expect(await sd.chats.get(C.id, id)).toBeNull();
    // a foreign or malformed chat id starts a fresh chat for D instead of touching C's
    const other = await sd.chats.append(D.id, id, turn);
    expect(other).not.toBe(id);
    expect(await sd.chats.append(D.id, "not-a-uuid", turn)).not.toBe(id);
    expect((await sc.chats.get(C.id, id))?.turns).toHaveLength(2);
    await sd.chats.remove(D.id, id);
    expect(await sc.chats.get(C.id, id)).not.toBeNull();
    await sc.chats.remove(C.id, id);
    expect(await sc.chats.get(C.id, id)).toBeNull();
  });

  it(`chat turns cap at MAX_TURNS (${MAX_TURNS}) and keep the newest`, async () => {
    const seeded = Array.from({ length: MAX_TURNS }, (_, i) => ({ question: `q${i}`, lines: [], source: "local", at: "2026-01-01T00:00:00.000Z" }));
    const ins = await admin.from("chats").insert({ user_id: C.id, title: "full", turns: seeded }).select("id").single();
    expect(ins.error).toBeNull();
    const id = ins.data!.id as string;
    await sc.chats.append(C.id, id, { question: "newest", lines: ["x"], source: "local" });
    const chat = await sc.chats.get(C.id, id);
    expect(chat?.turns).toHaveLength(MAX_TURNS);
    expect(chat?.turns[0].question).toBe("q1");
    expect(chat?.turns.at(-1)?.question).toBe("newest");
  });

  it(`chats cap at MAX_CHATS (${MAX_CHATS}) and drop the oldest`, async () => {
    await admin.from("chats").delete().eq("user_id", D.id);
    const base = Date.parse("2020-01-01T00:00:00Z");
    const rows = Array.from({ length: MAX_CHATS }, (_, i) => ({
      user_id: D.id,
      title: `seed-${i}`,
      updated_at: new Date(base + i * 60_000).toISOString(),
      turns: [],
    }));
    for (let i = 0; i < rows.length; i += 100) expect((await admin.from("chats").insert(rows.slice(i, i + 100))).error).toBeNull();
    expect(await sd.chats.list(D.id)).toHaveLength(MAX_CHATS);
    const id = await sd.chats.append(D.id, null, { question: "one too many", lines: [], source: "local" });
    const list = await sd.chats.list(D.id);
    expect(list).toHaveLength(MAX_CHATS);
    expect(list[0].id).toBe(id);
    expect(list.some((c) => c.title === "seed-0")).toBe(false);
    expect(list.some((c) => c.title === "seed-1")).toBe(true);
    const count = await admin.from("chats").select("id", { count: "exact", head: true }).eq("user_id", D.id);
    expect(count.count).toBe(MAX_CHATS);
  });
});

describe("delete_self (0002_account_delete.sql)", () => {
  let S: Actor;
  let T: Actor;
  let tPipelineId: number;
  let sPipelineId: number;
  // Tables added after 0002 (0003 to 0008). delete_self does not name them: their rows go by cascade from
  // auth.users (and from pipeline_items), so this test seeds one row in each and checks the cascade for real.
  const CASCADE_TABLES = ["job_notes", "follow_up_drafts", "cover_letters", "mock_interviews", "voice_samples", "voice_settings"] as const;

  beforeAll(async () => {
    S = await makeActor("self");
    T = await makeActor("keep");
    for (const a of [S, T]) {
      expect((await admin.from("profiles").insert({ user_id: a.id, data: { name: a.email } })).error).toBeNull();
      const j = await admin.from("pipeline_items").insert(job(a.id, `self-${a.id.slice(0, 6)}`)).select("id").single();
      expect(j.error).toBeNull();
      if (a === T) tPipelineId = j.data!.id;
      if (a === S) sPipelineId = j.data!.id;
      expect((await admin.from("chats").insert({ user_id: a.id, title: "chat", turns: [] })).error).toBeNull();
      expect((await admin.from("ai_usage").insert({ user_id: a.id, month, cents: 5 })).error).toBeNull();
    }
    // Through S's own session: service_role has no insert grant on these tables by design.
    const seeds: Record<(typeof CASCADE_TABLES)[number], Record<string, unknown>> = {
      job_notes: { user_id: S.id, pipeline_id: sPipelineId, raw: "S raw", summary: "S sum", next_focus: "S focus" },
      follow_up_drafts: { user_id: S.id, pipeline_id: sPipelineId, body: "S draft" },
      cover_letters: { user_id: S.id, pipeline_id: sPipelineId, body: "S letter" },
      mock_interviews: { user_id: S.id, pipeline_id: sPipelineId },
      voice_samples: { user_id: S.id, sample: "S voice" },
      voice_settings: { user_id: S.id, learn_from_approved: true },
    };
    for (const t of CASCADE_TABLES) {
      const ins = await S.client.from(t).insert(seeds[t]);
      expect(ins.error, `${t}: ${ins.error?.message}`).toBeNull();
      expect((await admin.from(t).select("user_id").eq("user_id", S.id)).data, t).toHaveLength(1);
    }
  });

  it("anon cannot call delete_self (42501)", async () => {
    const r = await anon().rpc("delete_self");
    expect(r.error?.code).toBe("42501");
  });

  it("a call with arguments finds no such function (PGRST202) and deletes nothing", async () => {
    const r = await S.client.rpc("delete_self", { uid: T.id });
    expect(r.error?.code).toBe("PGRST202");
    expect((await admin.auth.admin.getUserById(T.id)).data.user).not.toBeNull();
    expect((await admin.auth.admin.getUserById(S.id)).data.user).not.toBeNull();
    expect((await admin.from("profiles").select("user_id").eq("user_id", T.id)).data).toHaveLength(1);
  });

  it("a user deletes only themselves: rows, usage, invite and sign-in are gone, an id-only audit row exists, the other user is untouched", async () => {
    const retiredBefore = await retiredCents();
    const totalBefore = await monthTotal();
    const r = await S.client.rpc("delete_self");
    expect(r.error, r.error?.message).toBeNull();
    // S's 5 cents leave ai_usage but stay in the month's ceiling total (0009).
    expect(await retiredCents()).toBe(retiredBefore + 5);
    expect(await monthTotal()).toBe(totalBefore);

    for (const t of ["profiles", "pipeline_items", "chats", "ai_usage", ...CASCADE_TABLES]) {
      const { data, error } = await admin.from(t).select("user_id").eq("user_id", S.id);
      expect(error).toBeNull();
      expect(data, t).toEqual([]);
    }
    expect((await admin.from("invites").select("email").eq("email", S.email)).data).toEqual([]);
    expect((await admin.auth.admin.getUserById(S.id)).data.user).toBeNull();

    const audit = await admin.from("audit_log").select("*").eq("subject_id", S.id);
    expect(audit.error).toBeNull();
    expect(audit.data).toHaveLength(1);
    expect(audit.data![0].action).toBe("self_delete");
    expect(JSON.stringify(audit.data![0])).not.toContain(S.email);
    expect(Object.keys(audit.data![0]).sort()).toEqual(["action", "at", "id", "subject_id"]);

    // The other user is untouched.
    expect((await admin.from("profiles").select("user_id").eq("user_id", T.id)).data).toHaveLength(1);
    expect((await admin.from("pipeline_items").select("id").eq("id", tPipelineId)).data).toHaveLength(1);
    expect((await admin.from("chats").select("id").eq("user_id", T.id)).data).toHaveLength(1);
    expect(await usageCents(T.id)).toBe(5);
    expect((await admin.from("invites").select("email").eq("email", T.email)).data).toHaveLength(1);
    expect((await admin.auth.admin.getUserById(T.id)).data.user).not.toBeNull();
  });
});

// Needs 0003_job_notes.sql applied. Until it is, these fail with PGRST205 (no such table).
describe("job_notes (0003_job_notes.sql)", () => {
  let E: Actor;
  let F: Actor;
  let fJobId: number;
  let eJobId: number;

  beforeAll(async () => {
    E = await makeActor("note-e");
    F = await makeActor("note-f");
    // Rows go in through each user's own session: service_role has no grant on job_notes by design.
    const fj = await F.client.from("pipeline_items").insert(job(F.id, "note-f-1")).select("id").single();
    expect(fj.error).toBeNull();
    fJobId = fj.data!.id;
    const ej = await E.client.from("pipeline_items").insert(job(E.id, "note-e-1")).select("id").single();
    expect(ej.error).toBeNull();
    eJobId = ej.data!.id;
    const fn = await F.client.from("job_notes").insert({ user_id: F.id, pipeline_id: fJobId, raw: "F raw", summary: "F sum", next_focus: "F focus" });
    expect(fn.error).toBeNull();
  });

  it("a user can add and read own notes on own job", async () => {
    const ins = await E.client.from("job_notes").insert({ user_id: E.id, pipeline_id: eJobId, raw: "E raw", summary: "s", next_focus: "n" });
    expect(ins.error).toBeNull();
    const rows = await E.client.from("job_notes").select("raw");
    expect(rows.data).toEqual([{ raw: "E raw" }]);
  });

  it("E cannot read F's job_notes", async () => {
    const { data, error } = await E.client.from("job_notes").select("raw").eq("user_id", F.id);
    expect(error).toBeNull();
    expect(data).toEqual([]);
    const byJob = await E.client.from("job_notes").select("raw").eq("pipeline_id", fJobId);
    expect(byJob.data).toEqual([]);
  });

  it("E cannot insert a note pointing at F's pipeline row, with either user_id", async () => {
    const asSelf = await E.client.from("job_notes").insert({ user_id: E.id, pipeline_id: fJobId, raw: "x", summary: "s", next_focus: "n" });
    expect(asSelf.error?.code).toBe("23503");
    const asOther = await E.client.from("job_notes").insert({ user_id: F.id, pipeline_id: fJobId, raw: "x", summary: "s", next_focus: "n" });
    expect(asOther.error).not.toBeNull();
    expect((await F.client.from("job_notes").select("raw")).data).toEqual([{ raw: "F raw" }]);
  });

  it("the stores add and list notes for the user only, and refuse another user's job", async () => {
    const se = supabaseStores(E.client);
    const note = await se.notes.add(E.id, eJobId, { raw: "store raw", summary: "store sum", nextFocus: "store focus" });
    expect(note).toMatchObject({ pipelineId: eJobId, raw: "store raw", summary: "store sum", nextFocus: "store focus" });
    expect((await se.notes.list(E.id, eJobId))[0].id).toBe(note.id);
    expect(await se.notes.list(E.id, fJobId)).toEqual([]);
    const all = await se.notes.listAll(E.id);
    expect(all.map((x) => x.id)).toContain(note.id);
    expect(all.some((x) => x.raw === "F raw")).toBe(false);
    expect(await se.notes.listAll(F.id)).toEqual([]);
    await expect(se.notes.add(E.id, fJobId, { raw: "x", summary: "s", nextFocus: "n" })).rejects.toThrow(/not found/i);
  });

  it("service_role can select and delete job_notes; authenticated can neither update nor delete", async () => {
    const sel = await admin.from("job_notes").select("id").eq("user_id", F.id);
    expect(sel.error).toBeNull();
    expect(sel.data!.length).toBeGreaterThan(0);
    const upd = await F.client.from("job_notes").update({ summary: "changed" }).eq("user_id", F.id);
    expect(upd.error?.code).toBe("42501");
    const del = await F.client.from("job_notes").delete().eq("user_id", F.id);
    expect(del.error?.code).toBe("42501");
    expect((await F.client.from("job_notes").select("summary")).data).toEqual([{ summary: "F sum" }]);
    expect((await admin.from("job_notes").delete().eq("user_id", F.id)).error).toBeNull();
    expect((await admin.from("job_notes").select("id").eq("user_id", F.id)).data).toEqual([]);
  });

  it("deleting the pipeline row deletes its notes", async () => {
    expect((await E.client.from("job_notes").select("id").eq("pipeline_id", eJobId)).data!.length).toBeGreaterThan(0);
    expect((await E.client.from("pipeline_items").delete().eq("id", eJobId)).error).toBeNull();
    expect((await E.client.from("job_notes").select("id").eq("pipeline_id", eJobId)).data).toEqual([]);
  });
});

// Needs 0004_follow_up_drafts.sql applied. Until it is, these fail with PGRST205 (no such table).
describe("follow_up_drafts (0004_follow_up_drafts.sql)", () => {
  let G: Actor;
  let H: Actor;
  let gJobId: number;
  let hJobId: number;
  let hDraftId: string;

  beforeAll(async () => {
    G = await makeActor("draft-g");
    H = await makeActor("draft-h");
    const gj = await G.client.from("pipeline_items").insert(job(G.id, "draft-g-1")).select("id").single();
    expect(gj.error).toBeNull();
    gJobId = gj.data!.id;
    const hj = await H.client.from("pipeline_items").insert(job(H.id, "draft-h-1")).select("id").single();
    expect(hj.error).toBeNull();
    hJobId = hj.data!.id;
    const hd = await H.client.from("follow_up_drafts").insert({ user_id: H.id, pipeline_id: hJobId, body: "H body" }).select("id,status").single();
    expect(hd.error).toBeNull();
    expect(hd.data!.status).toBe("draft");
    hDraftId = hd.data!.id;
  });

  it("a user can add, read, edit and approve own drafts; a new draft is always `draft`", async () => {
    const ins = await G.client.from("follow_up_drafts").insert({ user_id: G.id, pipeline_id: gJobId, body: "G body" }).select("id,status,approved_at").single();
    expect(ins.error).toBeNull();
    expect(ins.data).toMatchObject({ status: "draft", approved_at: null });
    const sg = supabaseStores(G.client);
    const approved = await sg.drafts.approve(G.id, ins.data!.id);
    expect(approved.status).toBe("approved");
    expect(approved.approvedAt).toBeTruthy();
    const back = await sg.drafts.edit(G.id, ins.data!.id, "G edited");
    expect(back).toMatchObject({ body: "G edited", status: "draft" });
    expect(back.approvedAt).toBeUndefined();
  });

  it("an authenticated user cannot insert a draft that is already approved", async () => {
    const r = await G.client.from("follow_up_drafts").insert({ user_id: G.id, pipeline_id: gJobId, body: "x", status: "approved", approved_at: new Date().toISOString() });
    expect(r.error?.code).toBe("42501");
  });

  it("G cannot read H's drafts", async () => {
    const byUser = await G.client.from("follow_up_drafts").select("body").eq("user_id", H.id);
    expect(byUser.error).toBeNull();
    expect(byUser.data).toEqual([]);
    const byJob = await G.client.from("follow_up_drafts").select("body").eq("pipeline_id", hJobId);
    expect(byJob.data).toEqual([]);
    expect(await supabaseStores(G.client).drafts.list(G.id, hJobId)).toEqual([]);
  });

  it("G cannot edit or approve H's draft, and H's draft is unchanged", async () => {
    const upd = await G.client.from("follow_up_drafts").update({ body: "hijacked" }).eq("id", hDraftId).select("id");
    expect(upd.error).toBeNull();
    expect(upd.data).toEqual([]);
    const apr = await G.client.from("follow_up_drafts").update({ status: "approved", approved_at: new Date().toISOString() }).eq("id", hDraftId).select("id");
    expect(apr.data).toEqual([]);
    const sg = supabaseStores(G.client);
    await expect(sg.drafts.edit(G.id, hDraftId, "hijacked")).rejects.toThrow(/not found/i);
    await expect(sg.drafts.approve(G.id, hDraftId)).rejects.toThrow(/not found/i);
    const { data } = await H.client.from("follow_up_drafts").select("body,status").eq("id", hDraftId);
    expect(data).toEqual([{ body: "H body", status: "draft" }]);
  });

  it("G cannot insert a draft pointing at H's pipeline row, with either user_id", async () => {
    const asSelf = await G.client.from("follow_up_drafts").insert({ user_id: G.id, pipeline_id: hJobId, body: "x" });
    expect(asSelf.error?.code).toBe("23503");
    const asOther = await G.client.from("follow_up_drafts").insert({ user_id: H.id, pipeline_id: hJobId, body: "x" });
    expect(asOther.error).not.toBeNull();
    await expect(supabaseStores(G.client).drafts.create(G.id, hJobId, "x")).rejects.toThrow(/not found/i);
  });

  it("the database refuses approving an empty body, an unknown status, a stray approval stamp and an over-long body", async () => {
    const e = await H.client.from("follow_up_drafts").insert({ user_id: H.id, pipeline_id: hJobId, body: "   " }).select("id").single();
    expect(e.error).toBeNull();
    const approve = await H.client.from("follow_up_drafts").update({ status: "approved", approved_at: new Date().toISOString() }).eq("id", e.data!.id);
    expect(approve.error?.code).toBe("23514");
    const sent = await H.client.from("follow_up_drafts").update({ status: "sent" }).eq("id", e.data!.id);
    expect(sent.error?.code).toBe("23514");
    const stamp = await H.client.from("follow_up_drafts").update({ approved_at: new Date().toISOString() }).eq("id", e.data!.id);
    expect(stamp.error?.code).toBe("23514");
    const long = await H.client.from("follow_up_drafts").insert({ user_id: H.id, pipeline_id: hJobId, body: "x".repeat(4001) });
    expect(long.error?.code).toBe("23514");
  });

  it("service_role can select and delete drafts; authenticated cannot delete", async () => {
    const sel = await admin.from("follow_up_drafts").select("id").eq("user_id", H.id);
    expect(sel.error).toBeNull();
    expect(sel.data!.length).toBeGreaterThan(0);
    const del = await H.client.from("follow_up_drafts").delete().eq("user_id", H.id);
    expect(del.error?.code).toBe("42501");
    expect((await admin.from("follow_up_drafts").delete().eq("user_id", H.id)).error).toBeNull();
    expect((await admin.from("follow_up_drafts").select("id").eq("user_id", H.id)).data).toEqual([]);
  });

  it("deleting the pipeline row deletes its drafts", async () => {
    expect((await G.client.from("follow_up_drafts").select("id").eq("pipeline_id", gJobId)).data!.length).toBeGreaterThan(0);
    expect((await G.client.from("pipeline_items").delete().eq("id", gJobId)).error).toBeNull();
    expect((await G.client.from("follow_up_drafts").select("id").eq("pipeline_id", gJobId)).data).toEqual([]);
  });
});

// Needs 0005_voice_samples.sql applied. Until it is, these fail with PGRST205 (no such table).
describe("voice_samples (0005_voice_samples.sql)", () => {
  let G: Actor;
  let H: Actor;

  beforeAll(async () => {
    G = await makeActor("voice-g");
    H = await makeActor("voice-h");
    const ins = await H.client.from("voice_samples").insert({ user_id: H.id, sample: "H voice" });
    expect(ins.error).toBeNull();
  });

  it("a user can read, update and delete their own sample, through the store too", async () => {
    const sg = supabaseStores(G.client);
    expect(await sg.voice.get(G.id)).toBeNull();
    await sg.voice.save(G.id, "G voice");
    expect(await sg.voice.get(G.id)).toBe("G voice");
    const first = await sg.voice.getForExport(G.id);
    await sg.voice.save(G.id, "G voice edited");
    const second = await sg.voice.getForExport(G.id);
    expect(second!.sample).toBe("G voice edited");
    expect(second!.updatedAt >= first!.updatedAt).toBe(true);
    await sg.voice.remove(G.id);
    expect(await sg.voice.get(G.id)).toBeNull();
  });

  it("G cannot read H's sample", async () => {
    const byUser = await G.client.from("voice_samples").select("sample").eq("user_id", H.id);
    expect(byUser.error).toBeNull();
    expect(byUser.data).toEqual([]);
    expect(await supabaseStores(G.client).voice.get(H.id)).toBeNull();
  });

  it("G cannot upsert or update H's sample, and H's sample is unchanged", async () => {
    const up = await G.client.from("voice_samples").upsert({ user_id: H.id, sample: "hijacked" });
    expect(up.error).not.toBeNull();
    const upd = await G.client.from("voice_samples").update({ sample: "hijacked" }).eq("user_id", H.id).select("user_id");
    expect(upd.error).toBeNull();
    expect(upd.data).toEqual([]);
    const asSelf = await G.client.from("voice_samples").insert({ user_id: H.id, sample: "hijacked" });
    expect(asSelf.error).not.toBeNull();
    expect((await H.client.from("voice_samples").select("sample").eq("user_id", H.id)).data).toEqual([{ sample: "H voice" }]);
  });

  it("G cannot delete H's sample", async () => {
    const del = await G.client.from("voice_samples").delete().eq("user_id", H.id).select("user_id");
    expect(del.error).toBeNull();
    expect(del.data).toEqual([]);
    expect((await H.client.from("voice_samples").select("sample").eq("user_id", H.id)).data).toEqual([{ sample: "H voice" }]);
  });

  it("the database refuses an over-long sample", async () => {
    const long = await H.client.from("voice_samples").update({ sample: "x".repeat(3001) }).eq("user_id", H.id);
    expect(long.error?.code).toBe("23514");
  });

  it("service_role can select and delete a sample", async () => {
    const sel = await admin.from("voice_samples").select("user_id").eq("user_id", H.id);
    expect(sel.error).toBeNull();
    expect(sel.data!.length).toBe(1);
    expect((await admin.from("voice_samples").delete().eq("user_id", H.id)).error).toBeNull();
    expect((await admin.from("voice_samples").select("user_id").eq("user_id", H.id)).data).toEqual([]);
  });
});

// Needs 0008_voice_learning.sql applied. Until it is, these fail with PGRST205 (no such table).
describe("voice_settings (0008_voice_learning.sql)", () => {
  let G: Actor;
  let H: Actor;

  beforeAll(async () => {
    G = await makeActor("vset-g");
    H = await makeActor("vset-h");
    const ins = await H.client.from("voice_settings").insert({ user_id: H.id, learn_from_approved: true });
    expect(ins.error).toBeNull();
  });

  it("off by default; a user can turn their own setting on and off, through the store too", async () => {
    const sg = supabaseStores(G.client);
    expect(await sg.voice.getLearn(G.id)).toBe(false);
    expect(await sg.voice.getSettingsForExport(G.id)).toBeNull();
    await sg.voice.setLearn(G.id, true);
    expect(await sg.voice.getLearn(G.id)).toBe(true);
    await sg.voice.setLearn(G.id, false);
    expect(await sg.voice.getLearn(G.id)).toBe(false);
    const exp = await sg.voice.getSettingsForExport(G.id);
    expect(exp!.learnFromApproved).toBe(false);
    expect(typeof exp!.updatedAt).toBe("string");
  });

  it("G cannot read H's setting", async () => {
    const byUser = await G.client.from("voice_settings").select("learn_from_approved").eq("user_id", H.id);
    expect(byUser.error).toBeNull();
    expect(byUser.data).toEqual([]);
    expect(await supabaseStores(G.client).voice.getLearn(H.id)).toBe(false);
  });

  it("G cannot upsert, update or insert H's setting, and H's setting is unchanged", async () => {
    const up = await G.client.from("voice_settings").upsert({ user_id: H.id, learn_from_approved: false });
    expect(up.error).not.toBeNull();
    const upd = await G.client.from("voice_settings").update({ learn_from_approved: false }).eq("user_id", H.id).select("user_id");
    expect(upd.error).toBeNull();
    expect(upd.data).toEqual([]);
    const asOther = await G.client.from("voice_settings").insert({ user_id: H.id, learn_from_approved: false });
    expect(asOther.error).not.toBeNull();
    expect((await H.client.from("voice_settings").select("learn_from_approved").eq("user_id", H.id)).data).toEqual([{ learn_from_approved: true }]);
  });

  it("G cannot delete H's setting", async () => {
    const del = await G.client.from("voice_settings").delete().eq("user_id", H.id).select("user_id");
    expect(del.error).toBeNull();
    expect(del.data).toEqual([]);
    expect((await H.client.from("voice_settings").select("learn_from_approved").eq("user_id", H.id)).data).toEqual([{ learn_from_approved: true }]);
  });

  it("a user cannot move their row to another user id", async () => {
    const moved = await H.client.from("voice_settings").update({ user_id: G.id }).eq("user_id", H.id);
    expect(moved.error).not.toBeNull();
  });

  it("an authenticated user can delete their own setting", async () => {
    const sg = supabaseStores(G.client);
    await sg.voice.setLearn(G.id, true);
    const del = await G.client.from("voice_settings").delete().eq("user_id", G.id).select("user_id");
    expect(del.error).toBeNull();
    expect(del.data).toEqual([{ user_id: G.id }]);
    expect(await sg.voice.getLearn(G.id)).toBe(false);
  });

  it("service_role can select and delete a setting", async () => {
    const sel = await admin.from("voice_settings").select("user_id").eq("user_id", H.id);
    expect(sel.error).toBeNull();
    expect(sel.data!.length).toBe(1);
    expect((await admin.from("voice_settings").delete().eq("user_id", H.id)).error).toBeNull();
    expect((await admin.from("voice_settings").select("user_id").eq("user_id", H.id)).data).toEqual([]);
  });

  it("deleting the user deletes the setting (cascade from auth.users)", async () => {
    const T = await makeActor("vset-t");
    await supabaseStores(T.client).voice.setLearn(T.id, true);
    expect((await admin.from("voice_settings").select("user_id").eq("user_id", T.id)).data).toEqual([{ user_id: T.id }]);
    expect((await admin.auth.admin.deleteUser(T.id)).error).toBeNull();
    expect((await admin.from("voice_settings").select("user_id").eq("user_id", T.id)).data).toEqual([]);
  });
});

// Needs 0006_cover_letters.sql applied. Until it is, these fail with PGRST205 (no such table).
describe("cover_letters (0006_cover_letters.sql)", () => {
  let G: Actor;
  let H: Actor;
  let gJobId: number;
  let hJobId: number;
  let hLetterId: string;

  beforeAll(async () => {
    G = await makeActor("letter-g");
    H = await makeActor("letter-h");
    const gj = await G.client.from("pipeline_items").insert(job(G.id, "letter-g-1")).select("id").single();
    expect(gj.error).toBeNull();
    gJobId = gj.data!.id;
    const hj = await H.client.from("pipeline_items").insert(job(H.id, "letter-h-1")).select("id").single();
    expect(hj.error).toBeNull();
    hJobId = hj.data!.id;
    const hl = await H.client.from("cover_letters").insert({ user_id: H.id, pipeline_id: hJobId, body: "H letter" }).select("id,status").single();
    expect(hl.error).toBeNull();
    expect(hl.data!.status).toBe("draft");
    hLetterId = hl.data!.id;
  });

  it("a user can add, read, edit and approve own letters through the store; a new letter is always `draft`", async () => {
    const sg = supabaseStores(G.client);
    const created = await sg.coverLetters.create(G.id, gJobId, "G letter");
    expect(created).toMatchObject({ status: "draft", body: "G letter" });
    expect(created.approvedAt).toBeUndefined();
    const approved = await sg.coverLetters.approve(G.id, created.id);
    expect(approved.status).toBe("approved");
    expect(approved.approvedAt).toBeTruthy();
    expect((await sg.coverLetters.approve(G.id, created.id)).approvedAt).toBe(approved.approvedAt);
    const back = await sg.coverLetters.edit(G.id, created.id, "G edited");
    expect(back).toMatchObject({ body: "G edited", status: "draft" });
    expect(back.approvedAt).toBeUndefined();
    expect((await sg.coverLetters.listAll(G.id)).map((l) => l.id)).toContain(created.id);
  });

  it("an authenticated user cannot insert a letter that is already approved", async () => {
    const r = await G.client.from("cover_letters").insert({ user_id: G.id, pipeline_id: gJobId, body: "x", status: "approved", approved_at: new Date().toISOString() });
    expect(r.error?.code).toBe("42501");
  });

  it("G cannot read H's letters", async () => {
    const byUser = await G.client.from("cover_letters").select("body").eq("user_id", H.id);
    expect(byUser.error).toBeNull();
    expect(byUser.data).toEqual([]);
    expect((await G.client.from("cover_letters").select("body").eq("pipeline_id", hJobId)).data).toEqual([]);
    expect(await supabaseStores(G.client).coverLetters.list(G.id, hJobId)).toEqual([]);
  });

  it("G cannot edit or approve H's letter, and H's letter is unchanged", async () => {
    const upd = await G.client.from("cover_letters").update({ body: "hijacked" }).eq("id", hLetterId).select("id");
    expect(upd.error).toBeNull();
    expect(upd.data).toEqual([]);
    const apr = await G.client.from("cover_letters").update({ status: "approved", approved_at: new Date().toISOString() }).eq("id", hLetterId).select("id");
    expect(apr.data).toEqual([]);
    const sg = supabaseStores(G.client);
    await expect(sg.coverLetters.edit(G.id, hLetterId, "hijacked")).rejects.toThrow(/not found/i);
    await expect(sg.coverLetters.approve(G.id, hLetterId)).rejects.toThrow(/not found/i);
    const { data } = await H.client.from("cover_letters").select("body,status").eq("id", hLetterId);
    expect(data).toEqual([{ body: "H letter", status: "draft" }]);
  });

  it("G cannot insert a letter on H's job, with either user_id", async () => {
    const asSelf = await G.client.from("cover_letters").insert({ user_id: G.id, pipeline_id: hJobId, body: "x" });
    expect(asSelf.error?.code).toBe("23503");
    const asOther = await G.client.from("cover_letters").insert({ user_id: H.id, pipeline_id: hJobId, body: "x" });
    expect(asOther.error).not.toBeNull();
    await expect(supabaseStores(G.client).coverLetters.create(G.id, hJobId, "x")).rejects.toThrow(/not found/i);
  });

  it("the database refuses approving an empty body, an unknown status, a stray approval stamp and an over-long body", async () => {
    const e = await H.client.from("cover_letters").insert({ user_id: H.id, pipeline_id: hJobId, body: "   " }).select("id").single();
    expect(e.error).toBeNull();
    const approve = await H.client.from("cover_letters").update({ status: "approved", approved_at: new Date().toISOString() }).eq("id", e.data!.id);
    expect(approve.error?.code).toBe("23514");
    const sent = await H.client.from("cover_letters").update({ status: "sent" }).eq("id", e.data!.id);
    expect(sent.error?.code).toBe("23514");
    const stamp = await H.client.from("cover_letters").update({ approved_at: new Date().toISOString() }).eq("id", e.data!.id);
    expect(stamp.error?.code).toBe("23514");
    const long = await H.client.from("cover_letters").insert({ user_id: H.id, pipeline_id: hJobId, body: "x".repeat(8001) });
    expect(long.error?.code).toBe("23514");
  });

  it("service_role can select and delete letters; authenticated cannot delete", async () => {
    const sel = await admin.from("cover_letters").select("id").eq("user_id", H.id);
    expect(sel.error).toBeNull();
    expect(sel.data!.length).toBeGreaterThan(0);
    const del = await H.client.from("cover_letters").delete().eq("user_id", H.id);
    expect(del.error?.code).toBe("42501");
    expect((await admin.from("cover_letters").delete().eq("user_id", H.id)).error).toBeNull();
    expect((await admin.from("cover_letters").select("id").eq("user_id", H.id)).data).toEqual([]);
  });

  it("deleting the pipeline row deletes its letters", async () => {
    expect((await G.client.from("cover_letters").select("id").eq("pipeline_id", gJobId)).data!.length).toBeGreaterThan(0);
    expect((await G.client.from("pipeline_items").delete().eq("id", gJobId)).error).toBeNull();
    expect((await G.client.from("cover_letters").select("id").eq("pipeline_id", gJobId)).data).toEqual([]);
  });
});

// Needs 0007_mock_interviews.sql applied. Until it is, these fail with PGRST205 (no such table).
describe("mock_interviews (0007_mock_interviews.sql)", () => {
  let G: Actor;
  let H: Actor;
  let gJobId: number;
  let hJobId: number;
  let hInterviewId: string;
  const question = { role: "interviewer" as const, text: "Why this role?" };

  beforeAll(async () => {
    G = await makeActor("interview-g");
    H = await makeActor("interview-h");
    const gj = await G.client.from("pipeline_items").insert(job(G.id, "interview-g-1")).select("id").single();
    expect(gj.error).toBeNull();
    gJobId = gj.data!.id;
    const hj = await H.client.from("pipeline_items").insert(job(H.id, "interview-h-1")).select("id").single();
    expect(hj.error).toBeNull();
    hJobId = hj.data!.id;
    const sh = supabaseStores(H.client);
    hInterviewId = (await sh.interviews.start(H.id, hJobId)).id;
    await sh.interviews.append(H.id, hInterviewId, 0, [question]);
  });

  it("a user can start, append to, finish and list own interviews through the store; a new one is empty and open", async () => {
    const sg = supabaseStores(G.client);
    const started = await sg.interviews.start(G.id, gJobId);
    expect(started).toMatchObject({ pipelineId: gJobId, transcript: [], done: false });
    const one = await sg.interviews.append(G.id, started.id, 0, [{ role: "interviewer", text: "Q1" }]);
    expect(one.transcript).toEqual([{ role: "interviewer", text: "Q1" }]);
    // The race guard: a stale expected length is refused and changes nothing.
    await expect(sg.interviews.append(G.id, started.id, 0, [{ role: "interviewer", text: "stale" }])).rejects.toThrow(/another tab/);
    const done = await sg.interviews.finish(G.id, started.id, 1, [{ role: "candidate", text: "A1" }], "Feedback.");
    expect(done).toMatchObject({ done: true, feedback: "Feedback.", transcript: [{ role: "interviewer", text: "Q1" }, { role: "candidate", text: "A1" }] });
    await expect(sg.interviews.append(G.id, started.id, 2, [{ role: "interviewer", text: "Q2" }])).rejects.toThrow(/finished/);
    expect((await sg.interviews.list(G.id, gJobId)).map((i) => i.id)).toContain(started.id);
    expect((await sg.interviews.listAll(G.id)).map((i) => i.id)).toContain(started.id);
  });

  it("an authenticated user cannot insert an interview that is already done or has a transcript", async () => {
    const done = await G.client.from("mock_interviews").insert({ user_id: G.id, pipeline_id: gJobId, done: true, feedback: "x" });
    expect(done.error?.code).toBe("42501");
    const filled = await G.client.from("mock_interviews").insert({ user_id: G.id, pipeline_id: gJobId, transcript: [question] });
    expect(filled.error?.code).toBe("42501");
  });

  it("G cannot read H's interview", async () => {
    const byUser = await G.client.from("mock_interviews").select("id").eq("user_id", H.id);
    expect(byUser.error).toBeNull();
    expect(byUser.data).toEqual([]);
    expect((await G.client.from("mock_interviews").select("id").eq("id", hInterviewId)).data).toEqual([]);
    const sg = supabaseStores(G.client);
    expect(await sg.interviews.get(G.id, hInterviewId)).toBeNull();
    expect(await sg.interviews.list(G.id, hJobId)).toEqual([]);
  });

  it("G cannot append to or finish H's interview, and H's interview is unchanged", async () => {
    const upd = await G.client.from("mock_interviews").update({ transcript: [question, { role: "candidate", text: "hijack" }], turn_count: 2 }).eq("id", hInterviewId).select("id");
    expect(upd.error).toBeNull();
    expect(upd.data).toEqual([]);
    const fin = await G.client.from("mock_interviews").update({ done: true, feedback: "hijack" }).eq("id", hInterviewId).select("id");
    expect(fin.data).toEqual([]);
    const sg = supabaseStores(G.client);
    await expect(sg.interviews.append(G.id, hInterviewId, 1, [{ role: "candidate", text: "hijack" }])).rejects.toThrow(/not found/i);
    await expect(sg.interviews.finish(G.id, hInterviewId, 1, [], "hijack")).rejects.toThrow(/not found/i);
    const { data } = await H.client.from("mock_interviews").select("transcript,done,feedback").eq("id", hInterviewId);
    expect(data).toEqual([{ transcript: [question], done: false, feedback: null }]);
  });

  it("G cannot start an interview on H's job, with either user_id", async () => {
    const asSelf = await G.client.from("mock_interviews").insert({ user_id: G.id, pipeline_id: hJobId });
    expect(asSelf.error?.code).toBe("23503");
    const asOther = await G.client.from("mock_interviews").insert({ user_id: H.id, pipeline_id: hJobId });
    expect(asOther.error).not.toBeNull();
    await expect(supabaseStores(G.client).interviews.start(G.id, hJobId)).rejects.toThrow(/not found/i);
  });

  it("the database refuses feedback on an open interview, a wrong turn count, over-long feedback, too many turns, and any change once done", async () => {
    const e = await H.client.from("mock_interviews").insert({ user_id: H.id, pipeline_id: hJobId }).select("id").single();
    expect(e.error).toBeNull();
    const id = e.data!.id;
    expect((await H.client.from("mock_interviews").update({ feedback: "early" }).eq("id", id)).error?.code).toBe("23514");
    expect((await H.client.from("mock_interviews").update({ transcript: [question] }).eq("id", id)).error?.code).toBe("23514");
    expect((await H.client.from("mock_interviews").update({ done: true, feedback: "x".repeat(4001) }).eq("id", id)).error?.code).toBe("23514");
    const many = Array.from({ length: 15 }, () => question);
    expect((await H.client.from("mock_interviews").update({ transcript: many, turn_count: 15 }).eq("id", id)).error?.code).toBe("23514");
    const huge = [{ role: "candidate", text: "x".repeat(300_000) }];
    expect((await H.client.from("mock_interviews").update({ transcript: huge, turn_count: 1 }).eq("id", id)).error?.code).toBe("23514");
    expect((await H.client.from("mock_interviews").update({ done: true, feedback: "Fine." }).eq("id", id)).error).toBeNull();
    expect((await H.client.from("mock_interviews").update({ done: false, feedback: null }).eq("id", id)).error?.code).toBe("23514");
    expect((await H.client.from("mock_interviews").update({ transcript: [question], turn_count: 1 }).eq("id", id)).error?.code).toBe("23514");
  });

  it("service_role can select and delete interviews; authenticated cannot delete", async () => {
    const sel = await admin.from("mock_interviews").select("id").eq("user_id", H.id);
    expect(sel.error).toBeNull();
    expect(sel.data!.length).toBeGreaterThan(0);
    const del = await H.client.from("mock_interviews").delete().eq("user_id", H.id);
    expect(del.error?.code).toBe("42501");
    expect((await admin.from("mock_interviews").delete().eq("user_id", H.id)).error).toBeNull();
    expect((await admin.from("mock_interviews").select("id").eq("user_id", H.id)).data).toEqual([]);
  });

  it("deleting the pipeline row deletes its interviews", async () => {
    expect((await G.client.from("mock_interviews").select("id").eq("pipeline_id", gJobId)).data!.length).toBeGreaterThan(0);
    expect((await G.client.from("pipeline_items").delete().eq("id", gJobId)).error).toBeNull();
    expect((await G.client.from("mock_interviews").select("id").eq("pipeline_id", gJobId)).data).toEqual([]);
  });
});
