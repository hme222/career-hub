import { describe, expect, it } from "vitest";
import { approveMove, checkBody, createdText, editedText } from "./approval";

const base = { id: "x", pipelineId: 1, body: "Hello", createdAt: "2026-11-20T10:00:00.000Z" };

describe("shared approval moves (follow-up drafts and cover letters)", () => {
  it("create always gives draft with no approval stamp", () => {
    const t = createdText({ ...base });
    expect(t).toEqual({ ...base, status: "draft" });
    expect("approvedAt" in t).toBe(false);
  });

  it("approve: draft with text moves to approved; an approved one is unchanged; a blank body is refused naming the field", () => {
    expect(approveMove({ ...base, status: "draft" })).toBe("approve");
    expect(approveMove({ ...base, status: "approved", approvedAt: "2026-11-21T00:00:00.000Z" })).toBe("unchanged");
    expect(() => approveMove({ ...base, body: " \n ", status: "draft" })).toThrow("Value for body is empty.");
  });

  it("edit replaces the body, sends an approved text back to draft and clears approvedAt", () => {
    const next = editedText({ ...base, status: "approved", approvedAt: "2026-11-21T00:00:00.000Z" }, "New");
    expect(next).toEqual({ ...base, body: "New", status: "draft" });
    expect("approvedAt" in next).toBe(false);
  });

  it("checkBody refuses an over-long body naming the field, never the text", () => {
    expect(() => checkBody("secret".repeat(10), 59)).toThrow("Value for body is too long.");
    expect(() => checkBody("x".repeat(59), 59)).not.toThrow();
  });
});
