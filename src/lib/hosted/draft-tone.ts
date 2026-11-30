import { z } from "zod";

/**
 * The tone of a follow-up draft: a closed set, never free text. Shared by the client form (the radio options)
 * and the Server Action (the parse), so the client never imports the model module. The tone is not stored on the
 * draft. The instruction text each tone maps to lives server-side in src/lib/ai/draft-follow-up.ts.
 */

export const DRAFT_TONES = ["friendly", "firm", "final"] as const;
export type DraftTone = (typeof DRAFT_TONES)[number];
export const DEFAULT_DRAFT_TONE: DraftTone = "friendly";

export const UNKNOWN_TONE_MESSAGE = "Choose Friendly, Firm or Final check-in for the tone.";

export const DRAFT_TONE_OPTIONS: readonly { value: DraftTone; label: string; hint?: string }[] = [
  { value: "friendly", label: "Friendly" },
  { value: "firm", label: "Firm" },
  { value: "final", label: "Final check-in", hint: "A last polite note before you move on." },
];

const toneSchema = z.enum(DRAFT_TONES);

/** A missing value is the default (friendly); any other value outside the set is refused. The message never echoes the value. */
export function parseDraftTone(raw: string | undefined): { ok: true; tone: DraftTone } | { ok: false; message: string } {
  if (raw === undefined) return { ok: true, tone: DEFAULT_DRAFT_TONE };
  const r = toneSchema.safeParse(raw);
  return r.success ? { ok: true, tone: r.data } : { ok: false, message: UNKNOWN_TONE_MESSAGE };
}
