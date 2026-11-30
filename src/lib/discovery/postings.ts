import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { guardPostingText } from "@/lib/security/posting-guard";
import { htmlToText } from "./parse";
import { readPage } from "./page-reader";

/**
 * Posting text for the listings, so fit can be read from what a job actually
 * asks for. Only public job-board APIs are called, and only at fixed hosts:
 * the board and job id are pulled out of the listing link with strict
 * patterns and put into a fixed API address, so a hostile link cannot point
 * the fetch anywhere else. Text is untrusted: it is cleaned, scanned by the
 * posting guard, capped, and cached on this Mac for a week.
 */

const FILE = path.join(process.cwd(), ".data", "postings.json");
const TTL_MS = 7 * 86_400_000;
const RETRY_MS = 86_400_000;
const MAX_CHARS = 12_000;
const MAX_BYTES = 2_000_000;

export type PostingCache = Record<string, { at: string; text: string | null }>;

type Api = { api: string; pick: (json: unknown, id: string) => string | null; id: string; company: string; title: (json: unknown, id: string) => string };

const str = (v: unknown): string => (typeof v === "string" ? v : "");
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});

/** Public API address for a listing link, or null when the site has none we can read. */
export function postingApi(url: string): Api | null {
  let m = url.match(/^https:\/\/(?:job-boards|boards)\.greenhouse\.io\/([a-z0-9_-]{1,60})\/jobs\/(\d{4,14})(?:[/?#]|$)/i);
  if (m) return { api: `https://boards-api.greenhouse.io/v1/boards/${m[1]}/jobs/${m[2]}`, id: m[2], company: m[1], title: (j) => str(rec(j).title), pick: (j) => str(rec(j).content) || null };
  m = url.match(/^https:\/\/jobs\.ashbyhq\.com\/([a-z0-9_.-]{1,60})\/([0-9a-f-]{36})(?:[/?#]|$)/i);
  if (m) {
    return {
      api: `https://api.ashbyhq.com/posting-api/job-board/${m[1]}`,
      id: m[2],
      company: m[1],
      title: (j, id) => {
        const jobs = rec(j).jobs;
        return str((Array.isArray(jobs) ? jobs.map(rec).find((x) => x.id === id) : undefined)?.title);
      },
      pick: (j, id) => {
        const jobs = rec(j).jobs;
        const hit = Array.isArray(jobs) ? jobs.map(rec).find((x) => x.id === id) : undefined;
        return hit ? str(hit.descriptionHtml) || str(hit.descriptionPlain) || null : null;
      },
    };
  }
  m = url.match(/^https:\/\/apply\.workable\.com\/([a-z0-9-]{1,60})\/j\/([A-Za-z0-9]{6,20})(?:[/?#]|$)/);
  if (m) {
    return {
      api: `https://apply.workable.com/api/v2/accounts/${m[1]}/jobs/${m[2]}`,
      id: m[2],
      company: m[1],
      title: (j) => str(rec(j).title),
      pick: (j) => {
        const o = rec(j);
        return [str(o.description), str(o.requirements), str(o.benefits)].filter(Boolean).join("\n") || null;
      },
    };
  }
  m = url.match(/^https:\/\/jobs\.smartrecruiters\.com\/([A-Za-z0-9_-]{1,60})\/(\d{6,20})(?:[-/?#]|$)/);
  if (m) {
    return {
      api: `https://api.smartrecruiters.com/v1/companies/${m[1]}/postings/${m[2]}`,
      id: m[2],
      company: m[1],
      title: (j) => str(rec(j).name),
      pick: (j) => {
        const sections = rec(rec(rec(j).jobAd).sections);
        return Object.values(sections).map((v) => str(rec(v).text)).filter(Boolean).join("\n") || null;
      },
    };
  }
  m = url.match(/^https:\/\/jobs\.lever\.co\/([a-z0-9-]{1,60})\/([0-9a-f-]{36})(?:[/?#]|$)/i);
  if (m) return { api: `https://api.lever.co/v0/postings/${m[1]}/${m[2]}`, id: m[2], company: m[1], title: (j) => str(rec(j).text), pick: (j) => str(rec(j).description) || str(rec(j).descriptionPlain) || null };
  m = url.match(/^https:\/\/([a-z0-9-]{1,40})\.(wd\d{1,2})\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([A-Za-z0-9_-]{1,60})\/job\/([A-Za-z0-9_%.\-/]{1,200})$/);
  if (m) {
    return {
      api: `https://${m[1]}.${m[2]}.myworkdayjobs.com/wday/cxs/${m[1]}/${m[3]}/job/${m[4]}`,
      id: m[4],
      company: m[1],
      title: (j) => str(rec(rec(j).jobPostingInfo).title),
      pick: (j) => str(rec(rec(j).jobPostingInfo).jobDescription) || null,
    };
  }
  return null;
}

export async function loadPostingCache(): Promise<PostingCache> {
  try {
    return JSON.parse(await readFile(FILE, "utf8")) as PostingCache;
  } catch {
    return {};
  }
}

async function savePostingCache(c: PostingCache): Promise<void> {
  try {
    await mkdir(path.dirname(FILE), { recursive: true });
    await writeFile(FILE, JSON.stringify(c), { mode: 0o600 });
    await chmod(FILE, 0o600);
  } catch {
    // read-only disk: the dashboard works without the cache
  }
}

async function viaApi(api: Api): Promise<{ text: string; title?: string } | null> {
  try {
    const res = await fetch(api.api, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_BYTES) return null;
    const json = JSON.parse(new TextDecoder().decode(buf)) as unknown;
    const html = api.pick(json, api.id);
    if (!html) return null;
    // Greenhouse sends HTML escaped inside JSON text; decode before stripping tags.
    return { text: htmlToText(html.includes("&lt;") ? html.replace(/&lt;/g, "<").replace(/&gt;/g, ">") : html), title: api.title(json, api.id) || undefined };
  } catch {
    return null;
  }
}

const prettyCompany = (slug: string): string => slug.replace(/[-_.]+/g, " ").replace(/\s+\d+$/, "").replace(/\b\w/g, (c) => c.toUpperCase()).trim();

export type PostingDetails = { text: string; title?: string; company?: string };

/** One posting: the public board API when there is one, otherwise the page itself. Text is cleaned, scanned, and capped. */
export async function readPostingDetails(url: string): Promise<PostingDetails | null> {
  const api = postingApi(url);
  const viaA = api ? await viaApi(api) : null;
  const d: PostingDetails | null = viaA && api ? { text: viaA.text, title: viaA.title, company: prettyCompany(api.company) } : await readPage(url);
  if (!d) return null;
  const verdict = guardPostingText(d.text.slice(0, MAX_CHARS));
  return verdict.flagged ? null : { ...d, text: verdict.text };
}

async function fetchOne(url: string): Promise<string | null> {
  return (await readPostingDetails(url))?.text ?? null;
}

/**
 * Posting text for the given listing links. Cached links are returned as they
 * are; up to `max` missing ones are fetched, a few at a time, inside a time
 * budget. Whatever is left is picked up on a later load.
 */
export async function getPostings(
  urls: string[],
  opts: { max?: number; budgetMs?: number; concurrency?: number; onProgress?: (done: number, total: number) => void } = {},
): Promise<Map<string, string>> {
  const { max = 24, budgetMs = 7000, concurrency = 6, onProgress } = opts;
  const cache = await loadPostingCache();
  const now = Date.now();
  // A posting that could not be read is tried again after a day; one that was read is kept for a week.
  const fresh = (u: string) => cache[u] && now - Date.parse(cache[u].at) < (cache[u].text ? TTL_MS : RETRY_MS);
  const todo = urls.filter((u) => !fresh(u)).slice(0, max);
  const deadline = now + budgetMs;
  let i = 0;
  let done = 0;
  const worker = async () => {
    while (i < todo.length && Date.now() < deadline) {
      const u = todo[i++];
      cache[u] = { at: new Date().toISOString(), text: await fetchOne(u) };
      onProgress?.(++done, todo.length);
    }
  };
  if (todo.length) {
    // A posting read already under way when the budget runs out (an API try plus
    // a page read with redirects can take most of a minute) is not waited for;
    // that posting is read again on a later load.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const outOfTime = new Promise<void>((resolve) => (timer = setTimeout(resolve, budgetMs)));
    await Promise.race([Promise.all(Array.from({ length: concurrency }, worker)), outOfTime]);
    clearTimeout(timer);
    await savePostingCache(cache);
  }
  const out = new Map<string, string>();
  for (const u of urls) if (cache[u]?.text) out.set(u, cache[u].text as string);
  return out;
}
