import type { ApprovableText, Stores, UserId } from "@/lib/stores/types";

/**
 * What the drafting models may use to match a friend's tone: her own writing sample, and, only when she turned
 * on "learn from approved drafts", her own most recently approved follow-up drafts and cover letters.
 * Reads the caller's own rows through her own stores and nothing else: no model, no cap, no other user.
 * Both reach the model only inside the escaped <data> block, as tone references.
 */

export type VoiceContext = { sample?: string; examples: string[] };

/** Most approved texts passed as examples. */
export const MAX_VOICE_EXAMPLES = 3;
/** Longest slice of each example (characters). */
export const MAX_VOICE_EXAMPLE_CHARS = 800;

/** Newest approval first; ties go to the newer creation, then the larger id, so the order never depends on the store. */
function newestApprovedFirst(a: ApprovableText, b: ApprovableText): number {
  return (b.approvedAt ?? "").localeCompare(a.approvedAt ?? "") || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
}

export async function voiceContext(u: UserId, stores: Stores): Promise<VoiceContext> {
  const sample = (await stores.voice.get(u))?.trim() || undefined;
  const examples = (await stores.voice.getLearn(u)) ? await approvedExamples(u, stores) : [];
  return { ...(sample ? { sample } : {}), examples };
}

async function approvedExamples(u: UserId, stores: Stores): Promise<string[]> {
  const [drafts, letters] = await Promise.all([stores.drafts.listAll(u), stores.coverLetters.listAll(u)]);
  return [...drafts, ...letters]
    .filter((t) => t.status === "approved" && t.approvedAt)
    .toSorted(newestApprovedFirst)
    .map((t) => t.body.trim().slice(0, MAX_VOICE_EXAMPLE_CHARS))
    .filter(Boolean)
    .slice(0, MAX_VOICE_EXAMPLES);
}
