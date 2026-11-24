import { describe, expect, it } from "vitest";
import type { PipelineRecord } from "@/lib/jobs/types";
import { closedReasonNote, closedReasonOf, filterJobs, jobFlags, parseFilters, parseSort, sortJobs } from "./jobs-view";

const TODAY = "2026-11-24";
const rec = (o: Partial<PipelineRecord> & { id: number }): PipelineRecord => ({
  title: "Role",
  company: "Co",
  employerDomain: "",
  postingUrl: "",
  source: "manual",
  stage: "saved",
  jobKey: `k${o.id}`,
  createdAt: "2026-11-24T00:00:00.000Z",
  updatedAt: "2026-11-24T00:00:00.000Z",
  ...o,
});
const fresh = rec({ id: 1 });
const due = rec({ id: 2, stage: "applied", nextFollowUp: "2026-11-22", updatedAt: "2026-11-12T00:00:00.000Z" });
const stale = rec({ id: 3, stage: "applied", updatedAt: "2026-08-26T00:00:00.000Z" });
const closed = rec({ id: 4, stage: "closed", nextFollowUp: "2026-11-01" });
const all = [fresh, due, stale, closed];

describe("parseFilters", () => {
  it("defaults to active, any source", () => {
    expect(parseFilters({})).toEqual({ stage: "active", source: "all" });
  });
  it("reads stage and source, and falls back on anything unknown or repeated", () => {
    expect(parseFilters({ stage: "closed", source: "manual" })).toEqual({ stage: "closed", source: "manual" });
    expect(parseFilters({ stage: "all" }).stage).toBe("all");
    expect(parseFilters({ stage: "bogus", source: "x" })).toEqual({ stage: "active", source: "all" });
    expect(parseFilters({ stage: ["closed", "all"] }).stage).toBe("closed");
  });
});

describe("filterJobs", () => {
  it("default view lists the three active roles; closed shows the closed one; all shows four", () => {
    expect(filterJobs(all, parseFilters({})).map((r) => r.id)).toEqual([1, 2, 3]);
    expect(filterJobs(all, parseFilters({ stage: "closed" })).map((r) => r.id)).toEqual([4]);
    expect(filterJobs(all, parseFilters({ stage: "all" }))).toHaveLength(4);
  });
  it("filters by source", () => {
    const mixed = [fresh, rec({ id: 5, source: "email" })];
    expect(filterJobs(mixed, { stage: "all", source: "email" }).map((r) => r.id)).toEqual([5]);
  });
});

describe("jobFlags", () => {
  it("fresh role has no badge", () => {
    expect(jobFlags(fresh, TODAY)).toEqual({ followUp: null, stale: false });
  });
  it("follow-up due and overdue wording", () => {
    expect(jobFlags(due, TODAY).followUp).toBe("Follow-up overdue by 2 days");
    expect(jobFlags(rec({ id: 9, nextFollowUp: TODAY }), TODAY).followUp).toBe("Follow-up due today");
    expect(jobFlags(rec({ id: 9, nextFollowUp: "2026-11-23" }), TODAY).followUp).toBe("Follow-up overdue by 1 day");
    expect(jobFlags(rec({ id: 9, nextFollowUp: "2026-11-25" }), TODAY).followUp).toBeNull();
  });
  it("stale role is flagged; closed roles carry no badge", () => {
    expect(jobFlags(stale, TODAY).stale).toBe(true);
    expect(jobFlags(closed, TODAY)).toEqual({ followUp: null, stale: false });
  });
});

describe("sortJobs", () => {
  it("puts follow-ups first, then stale, then the rest", () => {
    expect(sortJobs([fresh, stale, due], TODAY).map((r) => r.id)).toEqual([2, 3, 1]);
  });
});

describe("closed reason note", () => {
  it("round-trips and ignores ordinary notes", () => {
    expect(closedReasonOf(closedReasonNote("withdrawn"))).toBe("withdrawn");
    expect(closedReasonOf("call back Tuesday")).toBeUndefined();
    expect(closedReasonOf(undefined)).toBeUndefined();
  });
});

describe("parseSort", () => {
  it("is the default view unless ?sort=best-fit, and ignores anything else", () => {
    expect(parseSort({})).toBe("default");
    expect(parseSort({ sort: "best-fit" })).toBe("best-fit");
    expect(parseSort({ sort: ["best-fit", "x"] })).toBe("best-fit");
    expect(parseSort({ sort: "bogus" })).toBe("default");
    expect(parseFilters({ sort: "best-fit" })).toEqual({ stage: "active", source: "all" });
  });
});
