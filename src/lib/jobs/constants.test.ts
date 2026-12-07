import { describe, expect, it } from "vitest";
import { daysUntilFollowUp, FOLLOW_UP_DAYS, isLegacyAutoFollowUp, isStale, STALE_DAYS, STALE_STAGES } from "./constants";
import * as pipeline from "./pipeline";

describe("constants", () => {
  it("pipeline re-exports the same values", () => {
    expect(pipeline.FOLLOW_UP_DAYS).toBe(FOLLOW_UP_DAYS);
    expect(pipeline.STALE_DAYS).toBe(STALE_DAYS);
    expect(FOLLOW_UP_DAYS).toBe(10);
    expect(STALE_DAYS).toBe(60);
    expect([...STALE_STAGES]).toEqual(["applied", "replied", "interview"]);
  });
});

describe("daysUntilFollowUp", () => {
  it("is null with no follow-up date", () => {
    expect(daysUntilFollowUp({}, "2026-01-10")).toBeNull();
    expect(daysUntilFollowUp({ nextFollowUp: null }, "2026-01-10")).toBeNull();
  });
  it("counts days ahead, zero today and negative when overdue", () => {
    expect(daysUntilFollowUp({ nextFollowUp: "2026-01-13" }, "2026-01-10")).toBe(3);
    expect(daysUntilFollowUp({ nextFollowUp: "2026-01-10" }, "2026-01-10")).toBe(0);
    expect(daysUntilFollowUp({ nextFollowUp: "2026-01-08" }, "2026-01-10")).toBe(-2);
    expect(daysUntilFollowUp({ nextFollowUp: "2026-03-01" }, "2026-02-27")).toBe(2);
  });
});

describe("isStale", () => {
  const today = "2026-06-01";
  it("is stale on the cutoff day and after, not before", () => {
    expect(isStale({ stage: "applied", updatedAt: "2026-04-02T10:00:00.000Z" }, today)).toBe(true);
    expect(isStale({ stage: "applied", updatedAt: "2026-04-03T23:59:00.000Z" }, today)).toBe(false);
  });
  it("only open stages go stale", () => {
    for (const stage of ["saved", "fit-checked", "offer", "closed"] as const) {
      expect(isStale({ stage, updatedAt: "2020-01-01T00:00:00.000Z" }, today)).toBe(false);
    }
    for (const stage of ["applied", "replied", "interview"] as const) {
      expect(isStale({ stage, updatedAt: "2020-01-01T00:00:00.000Z" }, today)).toBe(true);
    }
  });
  it("honors a custom number of days", () => {
    expect(isStale({ stage: "replied", updatedAt: "2026-05-20T00:00:00.000Z" }, today, 10)).toBe(true);
    expect(isStale({ stage: "replied", updatedAt: "2026-05-25T00:00:00.000Z" }, today, 10)).toBe(false);
  });
});

import { expiredSaved, isPostingExpired, POSTING_MAX_AGE_DAYS } from "./constants";

describe("isPostingExpired", () => {
  // Worked by hand: November has 30 days, so 3 Nov to 3 Dec is exactly 30 days and 2 Nov to 3 Dec is 31.
  const today = "2026-12-03";
  it("keeps a posting that is exactly 30 days old and expires one that is 31", () => {
    expect(POSTING_MAX_AGE_DAYS).toBe(30);
    expect(isPostingExpired("2026-11-03", today)).toBe(false);
    expect(isPostingExpired("2026-11-02", today)).toBe(true);
  });
  it("reads only the date part of a timestamp", () => {
    expect(isPostingExpired("2026-11-03T23:59:00.000Z", today)).toBe(false);
    expect(isPostingExpired("2026-11-02T00:00:01.000Z", today)).toBe(true);
  });
  it("never expires an unknown or unreadable date", () => {
    expect(isPostingExpired(undefined, today)).toBe(false);
    expect(isPostingExpired("", today)).toBe(false);
    expect(isPostingExpired("not a date", today)).toBe(false);
  });
});

describe("expiredSaved", () => {
  const today = "2026-12-03";
  it("returns only saved jobs with a stored posting date older than 30 days", () => {
    const jobs = [
      { id: 1, stage: "saved", postedOn: "2026-10-01" },
      { id: 2, stage: "fit-checked", postedOn: "2026-11-02" },
      { id: 3, stage: "saved", postedOn: "2026-11-20" },
      { id: 4, stage: "saved" },
      { id: 5, stage: "applied", postedOn: "2026-09-01" },
      { id: 6, stage: "closed", postedOn: "2026-09-01" },
    ] as const;
    expect(expiredSaved([...jobs], today).map((j) => j.id)).toEqual([1, 2]);
  });
});

describe("isLegacyAutoFollowUp", () => {
  it("recognises a date an older version set 10 days after Applied on a job with no contact", () => {
    expect(isLegacyAutoFollowUp({ appliedOn: "2026-11-03", nextFollowUp: "2026-11-13" })).toBe(true);
    expect(isLegacyAutoFollowUp({ appliedOn: "2026-12-25", nextFollowUp: "2027-01-04" })).toBe(true);
  });
  it("keeps a date set by hand that does not match the pattern", () => {
    expect(isLegacyAutoFollowUp({ appliedOn: "2026-11-03", nextFollowUp: "2026-11-20" })).toBe(false);
  });
  it("keeps any date on a job that has a contact", () => {
    expect(isLegacyAutoFollowUp({ appliedOn: "2026-11-03", nextFollowUp: "2026-11-13", contactName: "Sam Lee" })).toBe(false);
  });
  it("is false when either date is missing", () => {
    expect(isLegacyAutoFollowUp({ nextFollowUp: "2026-11-13" })).toBe(false);
    expect(isLegacyAutoFollowUp({ appliedOn: "2026-11-03" })).toBe(false);
  });
});
