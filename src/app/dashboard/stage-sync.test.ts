import { describe, expect, it } from "vitest";
import { syncStage, type StageSync } from "./stage-sync";

const start = (stage: "saved" | "applied"): StageSync => ({ current: stage, shown: stage, undoSeen: 0 });

describe("syncStage: the row's select always ends on what the database holds", () => {
  it("keeps a fresh local change while the page has not refreshed yet", () => {
    const s = { ...start("saved"), current: "applied" as const };
    expect(syncStage(s, { id: 1, prop: "saved", undone: null })).toBe(s);
  });

  it("follows a refreshed stage", () => {
    const s = { ...start("saved"), current: "applied" as const };
    expect(syncStage(s, { id: 1, prop: "applied", undone: null })).toEqual({ current: "applied", shown: "applied", undoSeen: 0 });
  });

  it("an Undo before the first refresh resets the select, even though the stage prop never changed", () => {
    // Saved -> Applied on the row, then Undo from the page notice before any refresh landed.
    const s = { ...start("saved"), current: "applied" as const };
    const next = syncStage(s, { id: 1, prop: "saved", undone: { id: 1, stage: "saved", n: 1 } });
    expect(next.current).toBe("saved");
    expect(next.undoSeen).toBe(1);
    // The same undo is applied once; a later local change is not overwritten by it.
    const later = { ...next, current: "applied" as const };
    expect(syncStage(later, { id: 1, prop: "saved", undone: { id: 1, stage: "saved", n: 1 } })).toBe(later);
  });

  it("ignores an Undo for another job", () => {
    const s = { ...start("saved"), current: "applied" as const };
    expect(syncStage(s, { id: 1, prop: "saved", undone: { id: 2, stage: "saved", n: 1 } }).current).toBe("applied");
  });
});
