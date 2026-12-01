import { describe, expect, it } from "vitest";
import { couldNotCheck, jobsForYouState, todayHeadline, todayState } from "./sources";
import type { TodayItem } from "./overview";

const item: TodayItem = { emoji: "💌", text: "1 job email looks like an interview or an offer. Check it first.", href: "#needs-answer", urgent: true };

describe("couldNotCheck", () => {
  it("names each source that failed, in plain words", () => {
    expect(couldNotCheck(["gmail"])).toBe("Couldn't check Gmail just now, so this list may be incomplete.");
    expect(couldNotCheck(["gmail", "admissions"])).toBe("Couldn't check Gmail and admissions mail just now, so this list may be incomplete.");
    expect(couldNotCheck(["gmail", "admissions", "pipeline"])).toBe("Couldn't check Gmail, admissions mail and your job list just now, so this list may be incomplete.");
  });
  it("is null when nothing failed", () => {
    expect(couldNotCheck([])).toBeNull();
  });
  it("lists each source once", () => {
    expect(couldNotCheck(["gmail", "gmail"])).toBe("Couldn't check Gmail just now, so this list may be incomplete.");
  });
});

describe("todayState", () => {
  it("is clear only when there is nothing and every source answered", () => {
    expect(todayState([], [])).toEqual({ status: "clear", note: null });
  });
  it("is never clear when a source Today depends on failed", () => {
    for (const s of ["gmail", "admissions", "pipeline"] as const) {
      const t = todayState([], [s]);
      expect(t.status).toBe("incomplete");
      expect(t.note).toMatch(/may be incomplete/);
    }
  });
  it("keeps the items and still warns when a source failed", () => {
    expect(todayState([item], ["gmail"])).toEqual({ status: "items", note: "Couldn't check Gmail just now, so this list may be incomplete." });
  });
  it("ignores a failure Today does not depend on (job scoring)", () => {
    expect(todayState([], ["ranking"])).toEqual({ status: "clear", note: null });
  });
});

describe("todayHeadline", () => {
  it("never says nothing needs you when a source failed", () => {
    expect(todayHeadline(0, todayState([], ["gmail"]))).not.toMatch(/Nothing needs you/);
    expect(todayHeadline(0, todayState([], []))).toMatch(/Nothing needs you today/);
  });
  it("counts the things that need you", () => {
    expect(todayHeadline(2, todayState([item, item], []))).toMatch(/^2 things need you today/);
    expect(todayHeadline(1, todayState([item], ["gmail"]))).toMatch(/^1 thing needs you today/);
  });
  it("says only how many things need her, with no \"everything else can wait\"", () => {
    expect(todayHeadline(2, todayState([item, item], []))).toBe("2 things need you today.");
  });
});

describe("jobsForYouState", () => {
  it("says there are no matching jobs only when none were found", () => {
    expect(jobsForYouState({ found: 0, ranked: false, failures: [] })).toEqual({ status: "none", note: null });
  });
  it("lists found jobs without scores, and says so, when scoring failed", () => {
    const s = jobsForYouState({ found: 12, ranked: false, failures: ["ranking"] });
    expect(s.status).toBe("unscored");
    expect(s.note).toMatch(/Scoring didn't finish/);
  });
  it("never claims no matching jobs when jobs were found but not ranked", () => {
    expect(jobsForYouState({ found: 3, ranked: false, failures: [] }).status).toBe("unscored");
  });
  it("is ranked when the scores came back", () => {
    expect(jobsForYouState({ found: 3, ranked: true, failures: [] })).toEqual({ status: "ranked", note: null });
  });
});
