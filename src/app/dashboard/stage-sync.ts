import type { PipelineStage } from "@/lib/jobs/types";

/**
 * Keeps a row's stage select equal to the database. Two things can change the stage behind the row:
 * a page refresh with a new `stage` prop, and an Undo from the page notice. An Undo can land before the
 * first refresh, when the prop has not changed at all, so the prop alone cannot tell the row to reset.
 * The notice therefore publishes each undo with a counter `n`; a row applies an undo for its id once.
 */

export type StageSync = { current: PipelineStage; shown: PipelineStage; undoSeen: number };
export type Undone = { id: number; stage: PipelineStage; n: number } | null;

/** The next state, or the same object when nothing changes (so a component can skip a state update). */
export function syncStage(s: StageSync, input: { id: number; prop: PipelineStage; undone: Undone }): StageSync {
  const { id, prop, undone } = input;
  if (undone && undone.id === id && undone.n !== s.undoSeen) return { current: undone.stage, shown: prop, undoSeen: undone.n };
  if (prop !== s.shown) return { ...s, current: prop, shown: prop };
  return s;
}
