import { randomBytes } from "node:crypto";
import { addDays } from "../src/lib/jobs/constants";
import { jobKey } from "../src/lib/jobs/job-key";

/**
 * Owner-run, DEV project only. Creates ONE throwaway invited test user with a made-up profile and
 * four made-up roles, so the hosted jobs pages can be checked by eye:
 *   - active and fresh      (no badge)
 *   - active, follow-up due (badge)
 *   - stale                 (badge)
 *   - closed                (only under the closed filter)
 * The default jobs view should list three; the closed one appears under ?stage=closed.
 *
 * Guard: it refuses to run unless BOTH hold, so it cannot be pointed at production by accident:
 *   1. the flag --dev is passed:   npm run seed-hosted-demo -- --dev
 *   2. SEED_DEMO_ALLOWED_HOST in the environment equals the host of the Supabase URL it would use
 *      (set it to the dev project's host, e.g. in .env.local; never to a production host).
 * It never prints keys. It prints only the test user's email and how to delete it. It sends nothing:
 * sign-in for this user is done with an admin-generated link, never an email.
 */

type DbError = { message: string } | null;

/** The slice of the Supabase admin client this script uses, so tests can inject a fake. */
export interface SeedClient {
  from(table: string): { insert(rows: Record<string, unknown> | Record<string, unknown>[]): PromiseLike<{ error: DbError }> };
  auth: {
    admin: {
      createUser(attrs: { email: string; email_confirm: boolean }): PromiseLike<{ data: { user: { id: string } | null } | null; error: DbError }>;
    };
  };
}

export interface SeedDeps {
  client: SeedClient;
  out(line: string): void;
  err(line: string): void;
  now(): Date;
  suffix(): string;
}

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

const stamp = (d: Date, daysAgo: number) => new Date(d.getTime() - daysAgo * 86_400_000).toISOString();
const POSTING = (what: string) =>
  `${what}\n\nYou will work with a small team to design clear, accessible patient-facing screens. Experience with Figma and user research is a plus. Salary range $90,000 to $110,000. You will report to the design lead and join a team of five. This is made-up demo text.`;

/** The four demo roles, dated relative to `now`. Pure, so the test can check each one. */
export function demoRows(userId: string, now: Date): Record<string, unknown>[] {
  const today = now.toISOString().slice(0, 10);
  const base = (title: string, company: string) => ({
    user_id: userId,
    title,
    company,
    employer_domain: "",
    posting_url: "",
    source: "manual",
    job_key: jobKey({ company, title }),
  });
  return [
    { ...base("Demo Fresh Designer", "Demo Fresh Co"), description: POSTING("Fresh and active."), stage: "saved", created_at: stamp(now, 0), updated_at: stamp(now, 0) },
    {
      ...base("Demo Follow-up Researcher", "Demo Due Co"),
      description: POSTING("Active with a follow-up due."),
      stage: "applied",
      applied_on: addDays(today, -12),
      next_follow_up: addDays(today, -2),
      created_at: stamp(now, 12),
      updated_at: stamp(now, 12),
    },
    {
      ...base("Demo Quiet Engineer", "Demo Stale Co"),
      description: POSTING("Stale: nothing has changed for a long time."),
      stage: "applied",
      applied_on: addDays(today, -90),
      created_at: stamp(now, 90),
      updated_at: stamp(now, 90),
    },
    {
      ...base("Demo Closed Writer", "Demo Closed Co"),
      description: POSTING("Closed."),
      stage: "closed",
      notes: "Closed reason: Rejected",
      created_at: stamp(now, 20),
      updated_at: stamp(now, 20),
    },
  ];
}

export async function run(d: SeedDeps): Promise<number> {
  const email = `hub-demo-${d.suffix()}@example.test`;
  let userId: string | undefined;
  try {
    await step("add invite", d.client.from("invites").insert({ email }));
    const created = await step("create test user", d.client.auth.admin.createUser({ email, email_confirm: true }));
    userId = created.data?.user?.id;
    if (!userId) throw new StepError("create test user");
    await step(
      "add profile",
      d.client.from("profiles").insert({
        user_id: userId,
        data: {
          identity: { firstName: "Demo", lastName: "Friend", email, phone: "", city: "Nowhere", linkedinUrl: "", portfolioUrl: "", headline: "Made-up test profile" },
          education: [],
          experience: [{ employer: "Demo Employer", title: "Product Designer", start: "2022" }],
          skills: ["figma", "user research", "accessibility"],
          owner: {},
        },
      }),
    );
    await step("add roles", d.client.from("pipeline_items").insert(demoRows(userId, d.now())));
  } catch (e) {
    d.err(e instanceof StepError ? `Failed at step: ${e.step}. Stopped.` : "Failed. Stopped.");
    d.err(`The test user may be partly created. Remove it with: npm run hosted-admin -- delete-user ${email}`);
    return 1;
  }
  d.out(`Test user: ${email}`);
  d.out("Four made-up roles were added. Nothing was sent to anyone.");
  d.out(`Delete it when you are done: npm run hosted-admin -- delete-user ${email}`);
  return 0;
}

/** Pure guard so it can be tested. Messages name what is missing or mismatched, never a key or a URL. */
export function checkSeedTarget(argv: string[], env: Record<string, string | undefined>): { ok: true; url: string; key: string } | { ok: false; message: string } {
  const url = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return { ok: false, message: "Missing Supabase URL or SUPABASE_SERVICE_ROLE_KEY. Set them in .env.local (dev project only)." };
  const problems: string[] = [];
  if (!argv.includes("--dev")) problems.push("the --dev flag (run: npm run seed-hosted-demo -- --dev)");
  const allowed = env.SEED_DEMO_ALLOWED_HOST?.trim().toLowerCase();
  let host = "";
  try {
    host = new URL(url).host.toLowerCase();
  } catch {
    problems.push("a valid Supabase URL");
  }
  if (!allowed) problems.push("SEED_DEMO_ALLOWED_HOST set to the dev project's host");
  else if (host && allowed !== host) problems.push("SEED_DEMO_ALLOWED_HOST matching the host of the Supabase URL (it does not)");
  if (problems.length) return { ok: false, message: `Refusing to seed: this writes made-up data to the project it connects to. Missing: ${problems.join("; ")}.` };
  return { ok: true, url, key };
}

async function main(): Promise<void> {
  try {
    process.loadEnvFile(".env.local");
  } catch {
    // No .env.local: fall back to the real environment.
  }
  const target = checkSeedTarget(process.argv.slice(2), process.env);
  if (!target.ok) {
    console.error(target.message);
    process.exit(1);
  }
  const { url, key } = target;
  const { createClient } = await import("@supabase/supabase-js");
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) as unknown as SeedClient;
  const code = await run({
    client,
    out: (l) => console.log(l),
    err: (l) => console.error(l),
    now: () => new Date(),
    suffix: () => randomBytes(4).toString("hex"),
  });
  process.exit(code);
}

if (typeof require !== "undefined" && require.main === module) {
  void main();
}
