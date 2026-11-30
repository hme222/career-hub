import { randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Job emails you marked Done on the dashboard, by Gmail thread id. Lives only
 * in .data/dismissed-mail.json on this Mac (owner-only file mode) and holds
 * ids and dates, never email text. Nothing here changes Gmail.
 */

export type Dismissed = Record<string, string>;

/** Gmail thread ids are hex. Anything else is refused, so a forged id can never reach the file. */
export const THREAD_ID = /^[0-9a-f]{6,32}$/i;

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

function defaultFile(): string {
  return process.env.CAREER_HUB_DISMISSED_PATH || path.join(process.cwd(), ".data", "dismissed-mail.json");
}

function checkId(threadId: string): void {
  if (!THREAD_ID.test(threadId)) throw new Error("Unknown email.");
}

export async function loadDismissed(file = defaultFile()): Promise<Dismissed> {
  try {
    const raw: unknown = JSON.parse(await readFile(file, "utf8"));
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out: Dismissed = {};
    for (const [k, v] of Object.entries(raw)) if (THREAD_ID.test(k) && typeof v === "string" && ISO.test(v)) out[k] = v;
    return out;
  } catch {
    return {};
  }
}

async function save(rows: Dismissed, file: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(rows, null, 2), { mode: 0o600 });
  await rename(tmp, file);
  await chmod(file, 0o600);
}

/**
 * Records Done against the message you were looking at (seenAt, its date as the
 * row showed it), not the click time: a message that arrived after the page
 * loaded must not be hidden unseen. Never later than now.
 */
export async function dismissThread(threadId: string, seenAt: string, now: Date, file = defaultFile()): Promise<void> {
  checkId(threadId);
  if (!ISO.test(seenAt) || Number.isNaN(Date.parse(seenAt))) throw new Error("Unknown email.");
  const seen = new Date(seenAt).toISOString();
  const rows = await loadDismissed(file);
  rows[threadId] = seen < now.toISOString() ? seen : now.toISOString();
  await save(rows, file);
}

export async function undoDismiss(threadId: string, file = defaultFile()): Promise<void> {
  checkId(threadId);
  const rows = await loadDismissed(file);
  if (!(threadId in rows)) return;
  delete rows[threadId];
  await save(rows, file);
}
