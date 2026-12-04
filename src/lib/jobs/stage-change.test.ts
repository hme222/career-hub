import { describe, expect, it } from "vitest";
import { isClosedReason, isPipelineStage, stageChange } from "./stage-change";

describe("stageChange", () => {
  it("closes an expired saved job with the Posting expired reason and keeps its notes", () => {
    expect(isClosedReason("expired")).toBe(true);
    expect(stageChange({ stage: "saved", notes: "Saved from UX Jobs board (2026-10-01)." }, "closed", "expired")).toEqual({
      stage: "closed",
      notes: "Closed reason: Posting expired\nSaved from UX Jobs board (2026-10-01).",
    });
  });
  it("only changes the stage when no reason is involved and notes stay as they are", () => {
    expect(stageChange({ stage: "applied", notes: "Saved from LinkedIn." }, "interview")).toEqual({ stage: "interview" });
    expect(stageChange({ stage: "saved", notes: undefined }, "applied")).toEqual({ stage: "applied" });
  });

  it("closing with a reason puts one reason line first and keeps the owner's notes", () => {
    expect(stageChange({ stage: "applied", notes: "Saved from LinkedIn." }, "closed", "rejected")).toEqual({
      stage: "closed",
      notes: "Closed reason: Rejected\nSaved from LinkedIn.",
    });
    expect(stageChange({ stage: "applied", notes: undefined }, "closed", "filled")).toEqual({ stage: "closed", notes: "Closed reason: Position filled" });
  });

  it("closing again replaces the old reason instead of stacking lines", () => {
    const r = stageChange({ stage: "closed", notes: "Closed reason: Rejected\nSaved from LinkedIn." }, "closed", "withdrawn");
    expect(r.notes).toBe("Closed reason: I withdrew\nSaved from LinkedIn.");
  });

  it("reopening removes the reason line and keeps the rest", () => {
    expect(stageChange({ stage: "closed", notes: "Closed reason: Rejected\nSaved from LinkedIn." }, "applied")).toEqual({
      stage: "applied",
      notes: "Saved from LinkedIn.",
    });
    expect(stageChange({ stage: "closed", notes: "Closed reason: Rejected" }, "interview")).toEqual({ stage: "interview", notes: "" });
  });
});

describe("guards", () => {
  it("accept only real stages and closed reasons", () => {
    expect(isPipelineStage("interview")).toBe(true);
    for (const v of ["Interview", "deleted", "", undefined, "__proto__"]) expect(isPipelineStage(v)).toBe(false);
    expect(isClosedReason("rejected")).toBe(true);
    for (const v of ["Rejected", "toString", "__proto__", ""]) expect(isClosedReason(v)).toBe(false);
  });
});
