import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { dedupeListings, parseAshbyBoard, parseGreenhouseBoard, type Listing, type Parsed } from "./parse";

/**
 * Roles from the job boards of companies the owner is watching. Each company
 * is named here with the board it publishes on; nothing is discovered or
 * guessed at run time. Only the two boards' public, documented job-list
 * addresses are called, built from the names below, https only, no redirects
 * followed, with a size cap, a pause between requests and one refresh per six
 * hours cached on this Mac. Role text is a stranger's writing and goes through
 * the same title, place and posting-guard filters as every other source.
 *
 * To watch another company, add a line. To check a board name, open
 * https://boards-api.greenhouse.io/v1/boards/<name>/jobs or
 * https://api.ashbyhq.com/posting-api/job-board/<name> in a browser.
 * Boards checked by hand on 4 December 2026.
 */
export type Watched = { company: string; ats: "greenhouse" | "ashby"; board: string };

export const WATCHLIST: Watched[] = [
  { company: "Thatch", ats: "greenhouse", board: "thatch" },
  { company: "Judi Health", ats: "greenhouse", board: "judihealth" },
  { company: "Forus", ats: "ashby", board: "forus" },
  { company: "Iterative Health", ats: "greenhouse", board: "iterativehealth" },
  { company: "Garner Health", ats: "greenhouse", board: "garnerhealth" },
  { company: "Solace", ats: "ashby", board: "solace" },
  { company: "Lila Sciences", ats: "greenhouse", board: "lilasciences" },
  { company: "CertifyOS", ats: "ashby", board: "certifyos" },
  { company: "Alan", ats: "ashby", board: "alan" },
  { company: "Isomorphic Labs", ats: "greenhouse", board: "isomorphiclabs" },
  { company: "BlinkRx", ats: "greenhouse", board: "blinkhealth" },
  { company: "Headway", ats: "ashby", board: "headway" },
  { company: "Talkiatry", ats: "ashby", board: "talkiatry" },
  { company: "Rightway", ats: "greenhouse", board: "rightwayhealthcare" },
  { company: "Abridge", ats: "ashby", board: "abridge" },
  { company: "Nourish", ats: "greenhouse", board: "usenourish" },
  { company: "Dandy", ats: "ashby", board: "dandy" },
  { company: "WHOOP", ats: "ashby", board: "whoop" },
  { company: "Rula", ats: "ashby", board: "rula" },
  { company: "Cadence", ats: "greenhouse", board: "cadencehealth" },
  { company: "Wellhub", ats: "greenhouse", board: "gympass" },
  { company: "Cohere Health", ats: "greenhouse", board: "coherehealth" },
  { company: "Grow Therapy", ats: "ashby", board: "grow-therapy" },
];

const FILE = path.join(process.cwd(), ".data", "company-boards.json");
const TTL_MS = 6 * 3_600_000;
const MAX_BYTES = 8_000_000;
const PAUSE_MS = 400;
const UA = "career-hub-personal-reader (one owner; reads public job lists every 6 hours)";

export type CompanyResult = { listings: Listing[]; suspicious: number; fetchedAt: string; failed: number };
const EMPTY: CompanyResult = { listings: [], suspicious: 0, fetchedAt: "", failed: 0 };

/** The one address read for a watched company, or null when its board name is not a plain name. */
export function boardAddress(w: Watched): string | null {
  if (!/^[a-z0-9][a-z0-9_.-]{0,59}$/i.test(w.board)) return null;
  return w.ats === "greenhouse" ? `https://boards-api.greenhouse.io/v1/boards/${w.board}/jobs?pay_transparency=true` : `https://api.ashbyhq.com/posting-api/job-board/${w.board}?includeCompensation=true`;
}

async function get(url: string): Promise<unknown> {
  const u = new URL(url);
  if (u.protocol !== "https:" || (u.hostname !== "boards-api.greenhouse.io" && u.hostname !== "api.ashbyhq.com")) throw new Error("not a watched job board");
  const res = await fetch(u, { redirect: "error", headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(15_000), cache: "no-store" });
  if (!res.ok) throw new Error(`${res.status}`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) throw new Error("too large");
  return JSON.parse(new TextDecoder().decode(buf));
}

async function readCache(): Promise<CompanyResult | null> {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as CompanyResult;
  } catch {
    return null;
  }
}

let reading: Promise<CompanyResult> | null = null;

/**
 * Matching roles from the watched companies: the cached copy if it is under
 * six hours old, otherwise a fresh read. With `waitMs`, a read that takes
 * longer returns the older copy (or nothing) and finishes in the background.
 * The 30-day rule is applied by the caller, with every other source.
 */
export async function getCompanyListings(now: Date = new Date(), opts: { waitMs?: number; watchlist?: Watched[]; pauseMs?: number } = {}): Promise<CompanyResult> {
  const cached = await readCache();
  if (cached && now.getTime() - Date.parse(cached.fetchedAt) < TTL_MS) return cached;
  const read = (reading ??= readCompanies(now, cached, opts.watchlist ?? WATCHLIST, opts.pauseMs ?? PAUSE_MS).finally(() => (reading = null)));
  if (opts.waitMs === undefined) return read;
  read.catch(() => {});
  let timer: ReturnType<typeof setTimeout> | undefined;
  const fallback = new Promise<CompanyResult>((resolve) => {
    timer = setTimeout(() => resolve(cached ?? EMPTY), opts.waitMs);
  });
  return Promise.race([read, fallback]).finally(() => clearTimeout(timer));
}

async function readCompanies(now: Date, cached: CompanyResult | null, watchlist: Watched[], pauseMs: number): Promise<CompanyResult> {
  const listings: Listing[] = [];
  let suspicious = 0;
  let failed = 0;
  for (const w of watchlist) {
    try {
      const url = boardAddress(w);
      if (!url) throw new Error("bad board name");
      const json = await get(url);
      const p: Parsed = w.ats === "greenhouse" ? parseGreenhouseBoard(json, w.company, w.board) : parseAshbyBoard(json, w.company, w.board);
      listings.push(...p.listings);
      suspicious += p.suspicious;
    } catch {
      failed++;
    }
    if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
  }
  if (watchlist.length > 0 && failed === watchlist.length) return cached ?? { ...EMPTY, failed };
  const fresh: CompanyResult = { listings: dedupeListings(listings), suspicious, fetchedAt: now.toISOString(), failed };
  try {
    await mkdir(path.dirname(FILE), { recursive: true });
    await writeFile(FILE, JSON.stringify(fresh), { mode: 0o600 });
    await chmod(FILE, 0o600);
  } catch {
    // an unwritable cache only means the next load asks again
  }
  return fresh;
}
