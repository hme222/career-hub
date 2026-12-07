import { describe, expect, it } from "vitest";
import type { PipelineRecord } from "@/lib/jobs/types";
import { buildWeeklyReport } from "./report";

const base = { employerDomain: "", postingUrl: "", source: "manual", jobKey: "k", createdAt: "" } as const;
const rec = (o: Partial<PipelineRecord> & Pick<PipelineRecord, "id" | "title" | "company" | "stage" | "updatedAt">): PipelineRecord => ({ ...base, ...o }) as PipelineRecord;

const TODAY = "2026-12-07";

/**
 * Hand-counted for 2026-12-07:
 *  1 Acme    applied    sent 12-05, 2 days ago         -> waiting, in last 30
 *  2 Beta    interview  sent 11-20 (17 days), replied  -> reply, interview, in last 30
 *  3 Gamma   closed     sent 10-01 (67 days), no reply date -> closed, missing a reply date
 *  4 Delta   applied    sent 09-01 (97 days), last change 09-01 -> waiting, STALE (60-day cutoff is 10-08)
 *  5 Epsilon saved      never sent
 * sent 4, last30 2, replied 1, interviews 1, offers 0, waiting 2, closed 1, saved 1.
 * Reply rate hidden: only 4 sent (needs 10).
 * Weeks (oldest first): 12-05 falls in the week 12-01..12-07, 11-20 in 11-17..11-23, others older than 8 weeks.
 * counts [0,0,0,0,0,1,0,1] -> this week 1, average 2/8 = 0.25 shown as 0.3, best 1.
 */
const jobs = [
  rec({ id: 1, title: "Product Designer", company: "Acme", stage: "applied", appliedOn: "2026-12-05", updatedAt: "2026-12-05" }),
  rec({ id: 2, title: "UX Researcher", company: "Beta", stage: "interview", appliedOn: "2026-11-20", repliedOn: "2026-11-27", updatedAt: "2026-11-27" }),
  rec({ id: 3, title: "Designer", company: "Gamma", stage: "closed", appliedOn: "2026-10-01", updatedAt: "2026-10-20" }),
  rec({ id: 4, title: "Researcher", company: "Delta", stage: "applied", appliedOn: "2026-09-01", updatedAt: "2026-09-01" }),
  rec({ id: 5, title: "Strategist", company: "Epsilon", stage: "saved", updatedAt: "2026-12-01" }),
];

describe("buildWeeklyReport", () => {
  const md = buildWeeklyReport(jobs, TODAY);

  it("states the hand-counted figures", () => {
    expect(md).toContain("Sent in the last 30 days: 2");
    expect(md).toContain("Sent, all time: 4");
    expect(md).toContain("Answered by a person: 1");
    expect(md).toContain("In interview now: 1");
    expect(md).toContain("Offers now: 0");
    expect(md).toContain("Waiting with no answer: 2");
    expect(md).toContain("Closed: 1");
    expect(md).toContain("Saved, not sent: 1");
  });

  it("hides the reply rate until 10 applications are sent, and says why", () => {
    expect(md).toContain("Reply rate: not shown until 10 applications are sent (4 so far).");
    expect(md).not.toMatch(/Reply rate: \d/);
  });

  it("shows a reply rate once there are 10 sent", () => {
    const many = Array.from({ length: 10 }, (_, i) =>
      rec({ id: 100 + i, title: `T${i}`, company: `C${i}`, stage: i < 3 ? "replied" : "applied", appliedOn: "2026-12-01", updatedAt: "2026-12-01" }),
    );
    expect(buildWeeklyReport(many, TODAY)).toContain("Reply rate: 30% (3 of 10)");
  });

  it("lists only the stale application, with its last-change date", () => {
    expect(md).toContain("Researcher, Delta: no change since 2026-09-01");
    expect(md).not.toContain("Acme: no change");
    expect(md).not.toContain("Beta: no change");
  });

  it("lists the closed application that has no reply date", () => {
    expect(md).toContain("Designer, Gamma");
    expect(md).toContain("closed with no reply date");
  });

  it("reports the weekly pace", () => {
    expect(md).toContain("This week: 1");
    expect(md).toContain("8-week average: 0.3");
    expect(md).toContain("Best week: 1");
  });

  it("says where the figures come from and what it does not cover", () => {
    expect(md).toContain("Built by code from the pipeline on 2026-12-07.");
    expect(md).toContain("Mail, portfolio and LinkedIn figures are not in this report.");
  });

  it("never prints notes, contacts or links", () => {
    const secret = [rec({ id: 9, title: "X", company: "Y", stage: "applied", appliedOn: "2026-12-05", updatedAt: "2026-12-05", notes: "SECRET NOTE", contactName: "Jane Recruiter", postingUrl: "https://secret.example.com/j" })];
    const out = buildWeeklyReport(secret, TODAY);
    expect(out).not.toContain("SECRET");
    expect(out).not.toContain("Jane");
    expect(out).not.toContain("secret.example.com");
  });

  it("says so, instead of printing zeros, when nothing is recorded", () => {
    expect(buildWeeklyReport([], TODAY)).toContain("No applications are recorded yet.");
  });
});
