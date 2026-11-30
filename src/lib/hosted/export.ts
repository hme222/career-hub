import type { Stores, UserId } from "@/lib/stores/types";

/**
 * What "Download my data" contains. Each section is one entry: add a table here and it is in the
 * export (profile, jobs, chats, interview notes, follow-up drafts, cover letters, the writing voice sample, the learn-from-approved setting and practice interviews so far). Sections read only through the user's own stores, so another
 * user's rows are never reachable. The user's own content is included as saved (their profile email too);
 * ids (user_id) and usage figures (ai_usage) are excluded.
 */
export type ExportSection = { key: string; load: (stores: Stores, userId: UserId) => Promise<unknown> };

export const EXPORT_SECTIONS: ExportSection[] = [
  { key: "profile", load: (s, u) => s.profile.get(u) },
  { key: "jobs", load: (s, u) => s.pipeline.list(u) },
  {
    key: "chats",
    load: async (s, u) => (await Promise.all((await s.chats.list(u)).map((c) => s.chats.get(u, c.id)))).filter((c) => c !== null),
  },
  { key: "notes", load: (s, u) => s.notes.listAll(u) },
  { key: "drafts", load: (s, u) => s.drafts.listAll(u) },
  { key: "coverLetters", load: (s, u) => s.coverLetters.listAll(u) },
  { key: "voice", load: (s, u) => s.voice.getForExport(u) },
  { key: "voiceSettings", load: (s, u) => s.voice.getSettingsForExport(u) },
  { key: "interviews", load: (s, u) => s.interviews.listAll(u) },
];

/** Keys that identify an account rather than describe the user's own content. Dropped wherever they appear. */
const ACCOUNT_KEYS = new Set(["user_id", "userId"]);

function scrub(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(scrub);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).filter(([k]) => !ACCOUNT_KEYS.has(k)).map(([k, v]) => [k, scrub(v)]));
  }
  return value;
}

export async function buildExport(stores: Stores, userId: UserId, now: Date = new Date()): Promise<string> {
  const out: Record<string, unknown> = { exportedAt: now.toISOString() };
  for (const section of EXPORT_SECTIONS) out[section.key] = scrub(await section.load(stores, userId));
  return JSON.stringify(out, null, 2);
}
