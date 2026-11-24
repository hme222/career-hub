import { describe, expect, it } from "vitest";
import { filterJobs, jobFlags, parseFilters } from "../src/lib/hosted/jobs-view";
import type { PipelineRecord } from "../src/lib/jobs/types";
import { demoRows, run, type SeedClient } from "./seed-hosted-demo";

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
