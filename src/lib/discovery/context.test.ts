import { describe, expect, it } from "vitest";
import type { PipelineRecord } from "@/lib/jobs/types";
import { jobKey } from "@/lib/jobs/job-key";
import { buildContext } from "./context";
import { rankListings, scoreListing } from "./score";

const rec = (o: Partial<PipelineRecord>): PipelineRecord => ({ id: 1, title: "Product Designer", company: "Globex", employerDomain: "", postingUrl: "https://x/1", source: "manual", stage: "saved", jobKey: "k1", createdAt: "", updatedAt: "", ...o });
const listing = { title: "Product Designer", company: "Globex", location: "", url: "https://x/1", source: "s", emailDate: "2026-11-16T00:00:00.000Z", family: "Digital Product Designer" as const, employment: "full-time" as const };

describe("buildContext: what counts as already applied", () => {
  it("a job closed straight from Saved (never applied) is not 'Already applied'", () => {
    const ctx = buildContext([rec({ stage: "closed", jobKey: "k1" })], [], new Map(), new Date("2026-11-17T00:00:00Z"));
    expect(ctx.trackedKeys.has("k1")).toBe(false);
  });

  it("a job closed after she applied still is", () => {
    const ctx = buildContext([rec({ stage: "closed", appliedOn: "2026-10-01", jobKey: "k1" })], [], new Map(), new Date("2026-11-17T00:00:00Z"));
    expect(ctx.trackedKeys.has("k1")).toBe(true);
  });

  it("so /check and the dashboard do not call a closed-from-saved job 'Already applied'", () => {
    const key = jobKey({ company: listing.company, title: listing.title, url: listing.url });
    const ctx = buildContext([rec({ stage: "closed", jobKey: key })], [], new Map());
    expect(scoreListing(listing, ctx).next).not.toBe("Already applied");
    const applied = buildContext([rec({ stage: "closed", appliedOn: "2026-10-01", jobKey: key })], [], new Map());
    expect(scoreListing(listing, applied).next).toBe("Already applied");
  });

  it("still keeps a closed-from-saved job out of the dashboard's match lists", () => {
    const key = jobKey({ company: listing.company, title: listing.title, url: listing.url });
    const ctx = buildContext([rec({ stage: "closed", jobKey: key })], [], new Map());
    const r = rankListings([listing], ctx);
    expect(r.all[0].closedUnapplied).toBe(true);
    expect([...r.best, ...r.nearest, ...r.interim]).toEqual([]);
    expect(r.skipped).toBe(1);
  });
});
