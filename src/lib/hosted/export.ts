import type { Stores, UserId } from "@/lib/stores/types";

/**
 * What "Download my data" contains. Each section is one entry: add a table here (notes and drafts
 * later) and it is in the export. Sections read only through the user's own stores, so another
 * user's rows are never reachable, and none touches ai_usage or any auth field.
 */
export type ExportSection = { key: string; load: (stores: Stores, userId: UserId) => Promise<unknown> };

export const EXPORT_SECTIONS: ExportSection[] = [
  {
    key: "profile",
    load: async (s, u) => {
      const p = await s.profile.get(u);
      // The profile's email is copied from the sign-in; sign-in details stay out of the export.
      if (!p) return null;
      const identity: Record<string, unknown> = { ...p.identity };
      delete identity.email;
      return { ...p, identity };
    },
  },
  { key: "jobs", load: (s, u) => s.pipeline.list(u) },
  {
    key: "chats",
    load: async (s, u) => (await Promise.all((await s.chats.list(u)).map((c) => s.chats.get(u, c.id)))).filter((c) => c !== null),
  },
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
