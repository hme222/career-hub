import { describe, expect, it } from "vitest";
import type { PipelineRecord } from "@/lib/jobs/types";
import { funnel, keyDates, paceSummary, todayQueue } from "./overview";

describe("paceSummary", () => {
  const weeks = (counts: number[]) => counts.map((count, i) => ({ weekStart: `2026-10-${String(i + 1).padStart(2, "0")}`, count }));
  it("reports this week (the last bucket), the 8-week average to one decimal, and the best week", () => {
    expect(paceSummary(weeks([0, 2, 5, 1, 0, 8, 3, 4]))).toEqual({ thisWeek: 4, average: 2.9, best: 8 });
  });
  it("is all zeros for no weeks or an empty stretch", () => {
    expect(paceSummary([])).toEqual({ thisWeek: 0, average: 0, best: 0 });
    expect(paceSummary(weeks([0, 0, 0]))).toEqual({ thisWeek: 0, average: 0, best: 0 });
  });
});

const rec = (o: Partial<PipelineRecord>): PipelineRecord => ({ id: 1, title: "t", company: "c", employerDomain: "", postingUrl: "https://x.com", source: "manual", stage: "saved", jobKey: "k", createdAt: "", updatedAt: "", ...o });
const today = "2026-11-18";

describe("funnel", () => {
  it("counts sent, replied and the rate only with enough applications", () => {
    const few = [rec({ stage: "applied", appliedOn: "2026-11-10" }), rec({ stage: "interview", appliedOn: "2026-10-01" })];
    const f = funnel(few, today);
    expect(f.sent).toBe(2);
    expect(f.replied).toBe(1);
    expect(f.replyRate).toBeNull();
    const many = [...Array.from({ length: 9 }, () => rec({ stage: "closed", appliedOn: "2026-05-01" })), rec({ stage: "replied", appliedOn: "2026-06-01" })];
    expect(funnel(many, today).replyRate).toBe(0.1);
  });
  it("does not count saved jobs as sent", () => {
    expect(funnel([rec({ stage: "saved" }), rec({ stage: "fit-checked" })], today)).toMatchObject({ sent: 0, saved: 2 });
  });
  it("counts the last 30 days and builds 8 weekly buckets ending today", () => {
    const f = funnel([rec({ stage: "applied", appliedOn: "2026-11-18" }), rec({ stage: "applied", appliedOn: "2026-10-01" })], today);
    expect(f.sentLast30).toBe(1);
    expect(f.weekly).toHaveLength(8);
    expect(f.weekly.at(-1)).toEqual({ weekStart: "2026-11-12", count: 1 });
  });
});

describe("keyDates", () => {
  const p = { id: "a", school: "Pratt", program: "MS IXD", deadline: "2027-01-15", dates: [{ date: "2026-12-01", label: "Financial aid" }], stage: "researching" };
  it("lists deadlines, extra dates and the nudge date, soonest first", () => {
    const ks = keyDates([p], () => [{ status: "waiting", lastDate: "2026-11-18T10:00:00Z", sentCount: 1 }], today);
    expect(ks.map((k) => [k.date, k.kind])).toEqual([["2026-11-25", "nudge"], ["2026-12-01", "custom"], ["2027-01-15", "deadline"]]);
    expect(ks[0].daysLeft).toBe(7);
  });
  it("adds no nudge when they wrote last", () => {
    expect(keyDates([p], () => [{ status: "replied", lastDate: "2026-11-18T10:00:00Z", sentCount: 1 }], today).some((k) => k.kind === "nudge")).toBe(false);
  });
});

describe("todayQueue", () => {
  it("puts urgent items first and ignores far dates", () => {
    const kd = keyDates([{ id: "a", school: "SVA", program: "", deadline: "2026-11-20", dates: [{ date: "2027-03-01", label: "Decision" }], stage: "x" }], () => [], today);
    const q = todayQueue({ answers: 0, programsWaitingOnYou: [], keyDates: kd, quiet: 3, today });
    expect(q[0].text).toContain("SVA: application deadline in 2 days");
    expect(q).toHaveLength(2);
  });
  it("is empty when nothing needs you", () => {
    expect(todayQueue({ answers: 0, programsWaitingOnYou: [], keyDates: [], quiet: 0, today })).toEqual([]);
  });
});
