import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { dedupeListings, isAggregatorUrl, originalLinkFromBoardPage, parseBoardCards, parseBoardFeed, type Listing } from "./parse";

/**
 * Roles from the UX Jobs board (jobs.uxjobs.io), the site behind the UX Jobs
 * Weekly newsletter. It lists far more roles than the newsletter prints, so the
 * hub reads it directly: the board's own documented partner feed of remote
 * roles, plus its public pages for New York, remote UX research, healthcare UX
 * and design engineering, which match your three target roles.
 *
 * Polite by design: fixed addresses only, https only, no redirects followed, a
 * plain user agent saying who is asking, one second between requests, a size
 * cap, and one refresh per six hours with the answer cached on this Mac. The
 * board's feed terms ask for a visible "Sourced by UX Jobs" credit (shown on
 * the dashboard) and to link to roles rather than republish descriptions. Page
 * text is a stranger's writing and goes through the same parser and posting
 * guard as the emails.
 */

export const BOARD_URL = "https://jobs.uxjobs.io/";
const FEED = "https://jobs.uxjobs.io/api/export/partner/remote.json";
const PAGES = ["ux-jobs-new-york", "remote-ux-researcher-jobs", "health-ux-jobs", "design-engineer-jobs"].map((p) => `https://jobs.uxjobs.io/${p}/`);
const FILE = path.join(process.cwd(), ".data", "ux-board.json");
const TTL_MS = 6 * 3_600_000;
const MAX_BYTES = 3_500_000;
const UA = "career-hub-personal-reader (one owner; reads a few public pages every 6 hours; contact via the site's feedback page)";

export type BoardResult = { listings: Listing[]; suspicious: number; fetchedAt: string; failed: number };

async function get(url: string, accept: string): Promise<string> {
  const u = new URL(url);
  if (u.protocol !== "https:" || u.hostname !== "jobs.uxjobs.io") throw new Error("not the UX Jobs board");
  const res = await fetch(u, { redirect: "error", headers: { "User-Agent": UA, Accept: accept }, signal: AbortSignal.timeout(20_000), cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status}`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw new Error("too large");
  return new TextDecoder().decode(buf);
}

async function readCache(): Promise<BoardResult | null> {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as BoardResult;
  } catch {
    return null;
  }
}

let reading: Promise<BoardResult> | null = null;

/**
 * Matching roles from the board: the cached copy if it is under six hours old,
 * otherwise a fresh read. If every request fails, the older copy (or nothing).
 * With `waitMs`, a fresh read that takes longer returns the older copy (or
 * nothing) at that point and keeps going, so the next load finds it cached.
 */
export async function getBoardListings(now: Date = new Date(), opts: { waitMs?: number } = {}): Promise<BoardResult> {
  const cached = await readCache();
  if (cached && now.getTime() - Date.parse(cached.fetchedAt) < TTL_MS) return cached;
  // One read at a time: a reload during a slow read waits for that read instead of asking the board again.
  const read = (reading ??= readBoard(now, cached).finally(() => (reading = null)));
  if (opts.waitMs === undefined) return read;
  read.catch(() => {}); // finishes in the background; it saves its own cache
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fallback = new Promise<BoardResult>((resolve) => {
    timer = setTimeout(() => resolve(cached ?? { listings: [], suspicious: 0, fetchedAt: "", failed: 0 }), opts.waitMs);
  });
  return Promise.race([read, fallback]).finally(() => clearTimeout(timer));
}

async function readBoard(now: Date, cached: BoardResult | null): Promise<BoardResult> {
  const listings: Listing[] = [];
  let suspicious = 0;
  let failed = 0;
  const jobs: { url: string; accept: string; parse: (body: string) => { listings: Listing[]; suspicious: number } }[] = [
    { url: FEED, accept: "application/json", parse: (b) => parseBoardFeed(JSON.parse(b)) },
    ...PAGES.map((url) => ({ url, accept: "text/html", parse: parseBoardCards })),
  ];
  for (const j of jobs) {
    try {
      const p = j.parse(await get(j.url, j.accept));
      listings.push(...p.listings);
      suspicious += p.suspicious;
    } catch {
      failed++;
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (failed === jobs.length) return cached ?? { listings: [], suspicious: 0, fetchedAt: "", failed };
  const fresh: BoardResult = { listings: dedupeListings(listings), suspicious, fetchedAt: now.toISOString(), failed };
  try {
    await mkdir(path.dirname(FILE), { recursive: true });
    await writeFile(FILE, JSON.stringify(fresh), { mode: 0o600 });
    await chmod(FILE, 0o600);
  } catch {
    // an unwritable cache only means the next load asks again
  }
  return fresh;
}

const ORIGINALS_FILE = path.join(process.cwd(), ".data", "ux-originals.json");
type Originals = Record<string, { at: string; original: string | null }>;

/**
 * Original posting links for roles whose only link is a UX Jobs role page: the
 * page's own Apply button names the employer's posting. Same polite rules as
 * the rest of this file (fixed host, one second apart, cached on this Mac); a
 * link found is kept for good, a miss is tried again after a day. At most
 * `max` pages are read per call, so a first run fills in over a few loads.
 */
export async function resolveOriginalLinks(urls: string[], opts: { max?: number; budgetMs?: number } = {}): Promise<Map<string, string>> {
  const { max = 8, budgetMs = 9000 } = opts;
  let cache: Originals = {};
  try {
    cache = JSON.parse(await readFile(ORIGINALS_FILE, "utf8")) as Originals;
  } catch {
    // nothing cached yet
  }
  const now = Date.now();
  const todo = urls.filter((u) => isAggregatorUrl(u) && new URL(u).hostname === "jobs.uxjobs.io" && !(cache[u] && (cache[u].original || now - Date.parse(cache[u].at) < 86_400_000))).slice(0, max);
  const deadline = now + budgetMs;
  for (const u of todo) {
    if (Date.now() > deadline) break;
    try {
      cache[u] = { at: new Date().toISOString(), original: originalLinkFromBoardPage(await get(u, "text/html")) };
    } catch {
      cache[u] = { at: new Date().toISOString(), original: null };
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  if (todo.length) {
    try {
      await mkdir(path.dirname(ORIGINALS_FILE), { recursive: true });
      await writeFile(ORIGINALS_FILE, JSON.stringify(cache), { mode: 0o600 });
      await chmod(ORIGINALS_FILE, 0o600);
    } catch {
      // an unwritable cache only means the next load asks again
    }
  }
  const out = new Map<string, string>();
  for (const u of urls) if (cache[u]?.original) out.set(u, cache[u].original as string);
  return out;
}
