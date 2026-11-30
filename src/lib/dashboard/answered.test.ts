import { describe, expect, it } from "vitest";
import { hiddenReason, threadState } from "./answered";

const msg = (id: string, iso: string, sent = false) => ({ id, internalDate: String(Date.parse(iso)), labelIds: sent ? ["SENT"] : ["INBOX"] });

describe("answered rule", () => {
  it("finds the newest incoming and newest sent message", () => {
    const s = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true), msg("c", "2026-11-01T12:00:00Z")]);
    expect(s).toEqual({ lastIncomingId: "c", lastIncoming: "2026-11-01T12:00:00.000Z", lastSent: "2026-11-02T10:00:00.000Z" });
  });
  it("hides a thread you replied to", () => {
    expect(hiddenReason(threadState([msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true)]))).toBe("replied");
  });
  it("shows it again when they write after your reply", () => {
    expect(hiddenReason(threadState([msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true), msg("c", "2026-11-03T10:00:00Z")]))).toBeNull();
  });
  it("hides a thread marked done, and shows it again on a newer message", () => {
    const s = threadState([msg("a", "2026-11-01T10:00:00Z")]);
    expect(hiddenReason(s, "2026-11-02T00:00:00.000Z")).toBe("done");
    const later = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("c", "2026-11-03T10:00:00Z")]);
    expect(hiddenReason(later, "2026-11-02T00:00:00.000Z")).toBeNull();
  });
  it("prefers replied over done, and never hides a thread with no incoming mail", () => {
    const s = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true)]);
    expect(hiddenReason(s, "2026-11-05T00:00:00.000Z")).toBe("replied");
    expect(hiddenReason(threadState([msg("b", "2026-11-02T10:00:00Z", true)]))).toBeNull();
  });
});
