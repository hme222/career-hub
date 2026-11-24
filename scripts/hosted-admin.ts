import { createInterface } from "node:readline/promises";

/**
 * Owner-only admin for the hosted hubs. Runs on the owner's machine, never in the deployed app.
 * This is the only place the service-role key is used. It sends nothing to anyone.
 */

/** Tables holding a user_id column. Later tasks extend this one list. ai_usage is cleared separately. */
export const USER_DATA_TABLES = ["profiles", "pipeline_items", "chats", "job_notes", "follow_up_drafts"];

/** Tables a later task creates. Until then a delete on them may report "table not found"; that means nothing to delete. */
export const NOT_YET_CREATED_TABLES = ["job_notes", "follow_up_drafts"];
/** PostgREST "table not in schema cache" and Postgres undefined_table. Only these codes are tolerated, and only for NOT_YET_CREATED_TABLES. */
const MISSING_TABLE_CODES = ["PGRST205", "42P01"];

type DbError = { message: string; code?: string } | null;
type SelectResult = { data: Record<string, unknown>[] | null; error: DbError };

/** The slice of the Supabase client this script uses, so tests can inject a fake. */
export interface AdminClient {
  from(table: string): {
    select(columns: string): PromiseLike<SelectResult> & { eq(column: string, value: unknown): PromiseLike<SelectResult> };
    insert(row: Record<string, unknown>): PromiseLike<{ error: DbError }>;
    delete(): { eq(column: string, value: unknown): PromiseLike<{ error: DbError }> };
  };
  auth: {
    admin: {
      listUsers(params: { page: number; perPage: number }): PromiseLike<{ data: { users: { id: string; email?: string | null }[] } | null; error: DbError }>;
      deleteUser(id: string): PromiseLike<{ error: DbError }>;
    };
  };
}

export interface Deps {
  client: AdminClient;
  out(line: string): void;
  err(line: string): void;
  confirm(prompt: string): Promise<string>;
  now(): Date;
}

const REMINDER = "Nothing was sent. Tell your friend yourself.";
const USAGE = "Usage: npm run hosted-admin -- <invite|revoke|list|usage|delete-user> [email]";

/** Failure carrying only a step name, never values from the database or the environment. */
class StepError extends Error {
  constructor(readonly step: string) {
    super(step);
  }
}

async function step<T extends { error: DbError }>(name: string, p: PromiseLike<T>): Promise<T> {
  let res: T;
  try {
    res = await p;
  } catch {
    throw new StepError(name);
  }
  if (res.error) throw new StepError(name);
  return res;
}

export function readEnv(env: Record<string, string | undefined>): { ok: true; url: string; key: string } | { ok: false; message: string } {
  // SUPABASE_URL wins; .env.local normally only has NEXT_PUBLIC_SUPABASE_URL, so fall back to it.
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const missing = [...(url ? [] : ["SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL)"]), ...(key ? [] : ["SUPABASE_SERVICE_ROLE_KEY"])];
  if (missing.length) return { ok: false, message: `Missing environment variable(s): ${missing.join(", ")}. Set them in .env.local.` };
  return { ok: true, url: url as string, key: key as string };
}

function normalizeEmail(raw: string | undefined): string | null {
  const e = (raw ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null;
}

async function listAllUsers(client: AdminClient, stopAt?: string): Promise<{ id: string; email: string }[]> {
  const found: { id: string; email: string }[] = [];
  for (let page = 1; ; page++) {
    const { data } = await step("list auth users", client.auth.admin.listUsers({ page, perPage: 1000 }));
    const users = data?.users ?? [];
    for (const u of users) {
      if (!u.email) continue;
      found.push({ id: u.id, email: u.email.toLowerCase() });
      if (stopAt && u.email.toLowerCase() === stopAt) return found;
    }
    if (users.length === 0) return found;
  }
}

async function invite(emailArg: string | undefined, d: Deps): Promise<number> {
  const email = normalizeEmail(emailArg);
  if (!email) {
    d.err("Give a valid email address.");
    return 1;
  }
  const { data } = await step("read invites", d.client.from("invites").select("email").eq("email", email));
  if (data && data.length > 0) {
    d.out(`${email} is already invited. No change.`);
  } else {
    await step("add invite", d.client.from("invites").insert({ email }));
    d.out(`Invited ${email}.`);
  }
  d.out(REMINDER);
  return 0;
}

async function revoke(emailArg: string | undefined, d: Deps): Promise<number> {
  const email = normalizeEmail(emailArg);
  if (!email) {
    d.err("Give a valid email address.");
    return 1;
  }
  await step("remove invite", d.client.from("invites").delete().eq("email", email));
  d.out(`Removed the invite for ${email} (if there was one).`);
  d.out(REMINDER);
  return 0;
}

async function list(d: Deps): Promise<number> {
  const { data } = await step("read invites", d.client.from("invites").select("email"));
  const users = new Set((await listAllUsers(d.client)).map((u) => u.email));
  const emails = (data ?? []).map((r) => String(r.email).toLowerCase()).sort();
  if (emails.length === 0) d.out("No invites.");
  for (const e of emails) d.out(`${e}  ${users.has(e) ? "signed up" : "not yet signed up"}`);
  return 0;
}

async function usage(d: Deps): Promise<number> {
  const month = d.now().toISOString().slice(0, 7);
  const { data } = await step("read ai usage", d.client.from("ai_usage").select("user_id, cents").eq("month", month));
  const emailById = new Map((await listAllUsers(d.client)).map((u) => [u.id, u.email]));
  const perUser = new Map<string, number>();
  for (const r of data ?? []) {
    const label = emailById.get(String(r.user_id)) ?? "(unknown user)";
    perUser.set(label, (perUser.get(label) ?? 0) + Number(r.cents ?? 0));
  }
  d.out(`AI usage for ${month} (UTC), in cents:`);
  let total = 0;
  for (const [label, cents] of [...perUser].sort()) {
    d.out(`${label}  ${cents}`);
    total += cents;
  }
  d.out(`Total  ${total}`);
  return 0;
}

async function deleteUser(emailArg: string | undefined, d: Deps): Promise<number> {
  const email = normalizeEmail(emailArg);
  if (!email) {
    d.err("Give a valid email address.");
    return 1;
  }
  const user = (await listAllUsers(d.client, email)).find((u) => u.email === email);
  if (!user) {
    d.out("User not found. Nothing was changed.");
    return 0;
  }
  const answer = await d.confirm(`This permanently deletes this user's data and sign-in. Type the email address again to continue: `);
  if (answer.trim().toLowerCase() !== email) {
    d.out("Cancelled. Nothing was deleted.");
    return 1;
  }
  // Invite first so the person cannot sign in again; the audit row only after the auth user is gone.
  const done: string[] = [];
  const doStep = async <T extends { error: DbError }>(name: string, p: PromiseLike<T>, tolerateMissingTable = false) => {
    try {
      if (tolerateMissingTable) {
        let res: T;
        try {
          res = await p;
        } catch {
          throw new StepError(name);
        }
        // Only a "table does not exist" error is "nothing to delete"; every other error still stops here.
        if (res.error && !MISSING_TABLE_CODES.includes(res.error.code ?? "")) throw new StepError(name);
      } else {
        await step(name, p);
      }
    } catch (e) {
      if (e instanceof StepError) {
        d.err(`Failed at step: ${name}. Stopped.`);
        d.err(`Completed before the failure: ${done.length ? done.join(", ") : "none"}.`);
        d.err(
          name === "write audit log"
            ? "The user is already deleted. Do NOT re-run; the audit row was not written."
            : "Safe to re-run: delete-user <email>",
        );
        return false;
      }
      throw e;
    }
    done.push(name);
    return true;
  };
  if (!(await doStep("remove invite", d.client.from("invites").delete().eq("email", email)))) return 1;
  for (const table of [...USER_DATA_TABLES, "ai_usage"]) {
    if (!(await doStep(`delete rows from ${table}`, d.client.from(table).delete().eq("user_id", user.id), NOT_YET_CREATED_TABLES.includes(table)))) return 1;
  }
  if (!(await doStep("delete auth user", d.client.auth.admin.deleteUser(user.id)))) return 1;
  if (!(await doStep("write audit log", d.client.from("audit_log").insert({ action: "delete-user", subject_id: user.id })))) return 1;
  d.out("Deleted the user and their data. Nothing was sent.");
  return 0;
}

/** Runs one command and returns the exit code. */
export async function run(argv: string[], d: Deps): Promise<number> {
  const [cmd, arg] = argv;
  try {
    switch (cmd) {
      case "invite":
        return await invite(arg, d);
      case "revoke":
        return await revoke(arg, d);
      case "list":
        return await list(d);
      case "usage":
        return await usage(d);
      case "delete-user":
        return await deleteUser(arg, d);
      default:
        d.err(USAGE);
        return 1;
    }
  } catch (e) {
    d.err(e instanceof StepError ? `Failed at step: ${e.step}. Stopped.` : "Failed. Stopped.");
    return 1;
  }
}

async function main(): Promise<void> {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // No .env.local: fall back to the real environment.
  }
  const env = readEnv(process.env);
  if (!env.ok) {
    console.error(env.message);
    process.exit(1);
  }
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(env.url, env.key, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as AdminClient;
  const code = await run(process.argv.slice(2), {
    client,
    out: (l) => console.log(l),
    err: (l) => console.error(l),
    confirm: async (prompt) => {
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        return await rl.question(prompt);
      } finally {
        rl.close();
      }
    },
    now: () => new Date(),
  });
  process.exit(code);
}

if (typeof require !== "undefined" && require.main === module) {
  void main();
}
