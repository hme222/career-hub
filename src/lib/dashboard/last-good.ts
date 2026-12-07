/**
 * The last good copy of a card's data, kept on this Mac.
 *
 * When Gmail does not answer, a card shows the last answer it got, marked with
 * how old it is, instead of going blank. Nothing here makes old data look
 * fresh: the result says it is stale and why, and the page says so too.
 */
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { withDeadline } from "./deadline";

export type Saved<T> = { savedAt: string; data: T };

const defaultDir = () => path.join(process.cwd(), ".data", "last-good");
const KEY = /^[a-z0-9-]+$/;

export async function saveLastGood<T>(key: string, data: T, dir = defaultDir(), now = new Date().toISOString()): Promise<void> {
  if (!KEY.test(key)) throw new Error(`Bad cache key: ${key}`);
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, `${key}.json`);
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify({ savedAt: now, data } satisfies Saved<T>));
  await rename(tmp, file);
}

export async function readLastGood<T>(key: string, dir = defaultDir()): Promise<Saved<T> | null> {
  if (!KEY.test(key)) return null;
  try {
    const saved = JSON.parse(await readFile(path.join(dir, `${key}.json`), "utf8")) as Saved<T>;
    return typeof saved.savedAt === "string" && "data" in saved ? saved : null;
  } catch {
    return null;
  }
}

export type Loaded<T> = { data?: T; error?: string; reauth?: boolean; staleAt?: string; staleReason?: string };

/** Fresh data, or the last good copy marked stale, or an error note. Never waits past the loader deadline. */
export async function loadWithFallback<T>(
  key: string,
  fn: () => Promise<T>,
  opts: { dir?: string; now?: string; isReauth?: (e: unknown) => boolean } = {},
): Promise<Loaded<T>> {
  try {
    const data = await withDeadline(fn());
    await saveLastGood(key, data, opts.dir, opts.now).catch(() => {});
    return { data };
  } catch (e) {
    const error = e instanceof Error ? e.message : "Something went wrong";
    const reauth = opts.isReauth?.(e) ?? false;
    if (!reauth) {
      const last = await readLastGood<T>(key, opts.dir);
      if (last) return { data: last.data, staleAt: last.savedAt, staleReason: error };
    }
    return { error, reauth };
  }
}
