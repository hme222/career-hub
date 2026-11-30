import { MAX_ANSWER_CHARS, MAX_FEEDBACK_CHARS, MAX_QUESTION_CHARS, MAX_TRANSCRIPT_TURNS, type InterviewTurn } from "./types";

/**
 * Shape checks for practice interview writes, shared by the memory and Supabase stores so they cannot drift.
 * Messages name the field, never the text.
 */

const ROLES = new Set(["interviewer", "candidate"]);

export function checkTurns(turns: InterviewTurn[]): void {
  for (const t of turns) {
    if (!ROLES.has(t?.role)) throw new Error("Value for role is not valid.");
    if (typeof t.text !== "string" || !t.text.trim()) throw new Error("Value for text is empty.");
    if (t.text.length > (t.role === "candidate" ? MAX_ANSWER_CHARS : MAX_QUESTION_CHARS)) throw new Error("Value for text is too long.");
  }
}

export function checkFeedback(feedback: string): void {
  if (typeof feedback !== "string" || !feedback.trim()) throw new Error("Value for feedback is empty.");
  if (feedback.length > MAX_FEEDBACK_CHARS) throw new Error("Value for feedback is too long.");
}

export function checkLength(total: number): void {
  if (total > MAX_TRANSCRIPT_TURNS) throw new Error("Value for transcript is too long.");
}

/** Only well-formed turns, copied field by field (a stored transcript is read back as plain JSON). */
export function toTurns(raw: unknown): InterviewTurn[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((t) =>
    t && typeof t === "object" && ROLES.has((t as InterviewTurn).role) && typeof (t as InterviewTurn).text === "string"
      ? [{ role: (t as InterviewTurn).role, text: (t as InterviewTurn).text }]
      : [],
  );
}
