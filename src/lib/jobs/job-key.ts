import { createHash } from "node:crypto";

/**
 * Canonical dedupe key for a posting: a pure, deterministic function of
 * company, title and (for non-Latin text) the portal's numeric id, so the same
 * job arriving from email, an alert and a site is stored once. Reimplemented
 * from ai-job-search's job_key (MIT), see NOTICE.
 *
 * Characters outside [a-z0-9] become separators, so "/" and "," can never leak
 * into a key or a folder name derived from it. Long parts are length-capped
 * and disambiguated by a hash of the full slug, so truncation is stable across
 * runs and two different long titles never collide.
 */

const COMPANY_MAX = 40;
const TITLE_MAX = 60;
const HASH_LEN = 6;
const FALLBACK_PREFIX = 20;

export function slugify(text: string): string {
  if (!text) return "";
  return text
    .normalize("NFKD")
    .replace(/[^\x00-\x7f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const sha1 = (s: string) => createHash("sha1").update(s, "utf8").digest("hex");

/** True when the ASCII fold dropped non-Latin letters, so the slug under-identifies the text. Latin letters with no decomposition (ø, æ, ß, ł) are deliberately not counted. */
function lostLetters(text: string): boolean {
  for (const ch of text.normalize("NFKD")) {
    if (ch.charCodeAt(0) < 128 || !/\p{L}/u.test(ch)) continue;
    if (!/\p{Script=Latin}/u.test(ch)) return true;
  }
  return false;
}

function cap(slug: string, limit: number): string {
  if (slug.length <= limit) return slug;
  return `${slug.slice(0, limit).replace(/-+$/, "")}-${sha1(slug).slice(0, HASH_LEN)}`;
}

function part(text: string, limit: number, urlId: string | undefined): string {
  const slug = slugify(text);
  if (!slug || lostLetters(text)) {
    const id = urlId ?? sha1(text).slice(0, 8);
    return [slug.slice(0, FALLBACK_PREFIX).replace(/-+$/, ""), id].filter(Boolean).join("-");
  }
  return cap(slug, limit);
}

export function jobKey(input: { company: string; title: string; url?: string }): string {
  const urlId = input.url?.match(/\d{6,}/)?.[0];
  return `${part(input.company, COMPANY_MAX, urlId)}_${part(input.title, TITLE_MAX, urlId)}`;
}
