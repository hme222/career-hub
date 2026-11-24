import { describe, expect, it } from "vitest";
import { filterJobs, jobFlags, parseFilters } from "../src/lib/hosted/jobs-view";
import type { PipelineRecord } from "../src/lib/jobs/types";
import { checkSeedTarget, demoRows, run, type SeedClient } from "./seed-hosted-demo";

const NOW = new Date("2026-11-24T12:00:00.000Z");
const TODAY = "2026-11-24";
type Row = Record<string, unknown>;

function fake(failOn?: string) {
  const inserted: Record<string, Row[]> = {};
  const client: SeedClient = {
    from(table) {
      return {
        insert(rows) {
          if (failOn === table) return Promise.resolve({ error: { message: "boom sentinel-secret" } });
          inserted[table] = [...(inserted[table] ?? []), ...(Array.isArray(rows) ? rows : [rows])];
          return Promise.resolve({ error: null });
        },
      };
    },
    auth: { admin: { createUser: async () => ({ data: { user: { id: "11111111-1111-4111-8111-111111111111" } }, error: null }) } },
  };
  return { client, inserted };
}

const toRecord = (r: Row, i: number): PipelineRecord => ({
  id: i + 1,
  title: r.title as string,
  company: r.company as string,
  employerDomain: "",
  postingUrl: "",
  source: "manual",
  stage: r.stage as PipelineRecord["stage"],
  nextFollowUp: r.next_follow_up as string | undefined,
  notes: r.notes as string | undefined,
  jobKey: r.job_key as string,
  createdAt: r.created_at as string,
  updatedAt: r.updated_at as string,
});

describe("seed-hosted-demo rows", () => {
  const records = demoRows("11111111-1111-4111-8111-111111111111", NOW).map(toRecord);

  it("default view lists three, closed appears under the closed filter", () => {
    expect(filterJobs(records, parseFilters({})).map((r) => r.company)).toEqual(["Demo Fresh Co", "Demo Due Co", "Demo Stale Co"]);
    expect(filterJobs(records, parseFilters({ stage: "closed" })).map((r) => r.company)).toEqual(["Demo Closed Co"]);
  });

  it("fresh shows no badge, follow-up shows the due badge, stale shows the stale badge", () => {
    const [fresh, due, stale] = records;
    expect(jobFlags(fresh, TODAY)).toEqual({ followUp: null, stale: false });
    expect(jobFlags(due, TODAY).followUp).toMatch(/overdue by 2 days/);
    expect(jobFlags(due, TODAY).stale).toBe(false);
    expect(jobFlags(stale, TODAY)).toEqual({ followUp: null, stale: true });
  });
});

describe("seed-hosted-demo run", () => {
  it("creates one invited user, a profile with owner {}, four roles, and prints only the email and the delete command", async () => {
    const { client, inserted } = fake();
    const out: string[] = [];
    const code = await run({ client, out: (l) => out.push(l), err: (l) => out.push(l), now: () => NOW, suffix: () => "abc123" });
    expect(code).toBe(0);
    expect(inserted.invites).toEqual([{ email: "hub-demo-abc123@example.test" }]);
    expect(inserted.pipeline_items).toHaveLength(4);
    expect((inserted.profiles[0].data as { owner: unknown }).owner).toEqual({});
    expect(out.join("\n")).toContain("Test user: hub-demo-abc123@example.test");
    expect(out.join("\n")).toContain("npm run hosted-admin -- delete-user hub-demo-abc123@example.test");
  });

  it("on failure names the step and the cleanup command, never the database message", async () => {
    const { client } = fake("pipeline_items");
    const out: string[] = [];
    const code = await run({ client, out: (l) => out.push(l), err: (l) => out.push(l), now: () => NOW, suffix: () => "abc123" });
    expect(code).toBe(1);
    const text = out.join("\n");
    expect(text).toContain("Failed at step: add roles");
    expect(text).toContain("delete-user hub-demo-abc123@example.test");
    expect(text).not.toContain("sentinel-secret");
  });
});

describe("seed guard", () => {
  const env = { NEXT_PUBLIC_SUPABASE_URL: "https://dev-ref.example.test", SUPABASE_SERVICE_ROLE_KEY: "sentinel-key", SEED_DEMO_ALLOWED_HOST: "dev-ref.example.test" };

  it("runs only with --dev and a matching allowed host", () => {
    expect(checkSeedTarget(["--dev"], env)).toEqual({ ok: true, url: "https://dev-ref.example.test", key: "sentinel-key" });
  });

  it("refuses without the flag, naming it", () => {
    const r = checkSeedTarget([], env);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toContain("--dev");
  });

  it("refuses when the allowed host is unset or does not match, without printing keys or URLs", () => {
    for (const e of [{ ...env, SEED_DEMO_ALLOWED_HOST: undefined }, { ...env, SEED_DEMO_ALLOWED_HOST: "prod.example.test" }]) {
      const r = checkSeedTarget(["--dev"], e);
      expect(r.ok).toBe(false);
      const m = !r.ok ? r.message : "";
      expect(m).toContain("SEED_DEMO_ALLOWED_HOST");
      expect(m).not.toContain("sentinel-key");
      expect(m).not.toContain("example.test");
    }
  });

  it("refuses when the URL or key is missing", () => {
    expect(checkSeedTarget(["--dev"], { ...env, SUPABASE_SERVICE_ROLE_KEY: undefined }).ok).toBe(false);
    expect(checkSeedTarget(["--dev"], { ...env, NEXT_PUBLIC_SUPABASE_URL: undefined }).ok).toBe(false);
  });
});
