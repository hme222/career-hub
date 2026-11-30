import type { ApprovableText } from "./types";

/**
 * The one copy of the moves between ApprovalStatus states (see the comment on ApprovalStatus in ./types.ts),
 * shared by follow-up drafts and cover letters in both the in-memory and the Supabase stores. Pure: no
 * storage, no clock. Errors name the field only, never the text.
 */

/** Refuses a body longer than `max`, naming the field only. */
export function checkBody(body: string, max: number): void {
  if (body.length > max) throw new Error("Value for body is too long.");
}

/** create: always `draft`, with no approval stamp. */
export function createdText(t: Omit<ApprovableText, "status" | "approvedAt">): ApprovableText {
  return { id: t.id, pipelineId: t.pipelineId, body: t.body, status: "draft", createdAt: t.createdAt };
}

/** edit: the body is replaced and the text goes back to `draft`, with `approvedAt` cleared. */
export function editedText(cur: ApprovableText, body: string): ApprovableText {
  return createdText({ id: cur.id, pipelineId: cur.pipelineId, body, createdAt: cur.createdAt });
}

/** The fields an edit writes, for a database update (approved_at cleared to null). */
export const EDIT_STATUS = { status: "draft", approved_at: null } as const;

/**
 * approve: an already approved text is left as it is ("unchanged", so approving twice keeps the first stamp);
 * a draft with a blank body is refused naming the field; any other draft moves ("approve").
 */
export function approveMove(cur: ApprovableText): "unchanged" | "approve" {
  if (cur.status === "approved") return "unchanged";
  if (!cur.body.trim()) throw new Error("Value for body is empty.");
  return "approve";
}
