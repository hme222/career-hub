import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { htmlToText } from "./parse";

/**
 * Reads a job posting from an ordinary web page when the site has no public
 * job-board API. Listing links come from newsletters written by strangers, so
 * every request is made safely: https only, the host must resolve to public
 * addresses (no localhost, private or link-local ranges), redirects are
 * followed by hand and checked at each hop, the body is size-capped, and
 * nothing from the page is ever executed.
 */

const MAX_BYTES = 3_000_000;
const MAX_HOPS = 4;

/** True for an address that is safe to connect to: not loopback, private, link-local, CGNAT, multicast or reserved. */
export function isPublicIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    return true;
  }
  if (v === 6) {
    const t = ip.toLowerCase();
    if (t === "::" || t === "::1") return false;
    if (t.startsWith("fc") || t.startsWith("fd") || t.startsWith("fe8") || t.startsWith("fe9") || t.startsWith("fea") || t.startsWith("feb") || t.startsWith("ff")) return false;
    const mapped = t.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    return mapped ? isPublicIp(mapped[1]) : true;
  }
  return false;
}

async function assertPublic(hostname: string): Promise<void> {
  if (isIP(hostname)) {
    if (!isPublicIp(hostname)) throw new Error("blocked address");
    return;
  }
  const addrs = await lookup(hostname, { all: true });
  if (!addrs.length || addrs.some((a) => !isPublicIp(a.address))) throw new Error("blocked address");
}

async function safeGet(startUrl: string): Promise<string | null> {
  let url = startUrl;
  for (let hop = 0; hop <= MAX_HOPS; hop++) {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.username || u.password) return null;
    await assertPublic(u.hostname);
    const res = await fetch(u, {
      redirect: "manual",
      signal: AbortSignal.timeout(9000),
      cache: "no-store",
      headers: { Accept: "text/html,application/xhtml+xml", "User-Agent": "Mozilla/5.0 (compatible; personal-job-search-reader)" },
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) return null;
      url = new URL(loc, u).toString();
      continue;
    }
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    return buf.byteLength > MAX_BYTES ? null : new TextDecoder().decode(buf);
  }
  return null;
}

type Json = Record<string, unknown>;

function findJobPosting(node: unknown): Json | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findJobPosting(n);
      if (hit) return hit;
    }
    return null;
  }
  if (node && typeof node === "object") {
    const o = node as Json;
    const type = o["@type"];
    if (type === "JobPosting" || (Array.isArray(type) && type.includes("JobPosting"))) return o;
    return findJobPosting(o["@graph"]);
  }
  return null;
}

export type PageDetails = { text: string; title?: string; company?: string };

function clean(v: unknown): string | undefined {
  if (typeof v !== "string" || !v.trim()) return undefined;
  // A page <title> often carries the site name: "UX Designer - Careers", "Designer | Acme Jobs".
  const t = v.replace(/\s+/g, " ").trim().replace(/\s*[-|\u2013\u2014]\s*(careers?|jobs?|job openings?|current openings?|apply( now)?)\s*$/i, "");
  return t.slice(0, 140) || undefined;
}

/** The schema.org JobPosting most career pages embed for search engines: description, title, employer. */
export function jobPostingFromHtml(html: string): PageDetails | null {
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const jp = findJobPosting(JSON.parse(m[1]));
      const d = jp && typeof jp.description === "string" ? jp.description : "";
      if (jp && d.length > 300) {
        const decoded = d.includes("&lt;") ? d.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&") : d;
        const org = jp.hiringOrganization as Json | string | undefined;
        return { text: htmlToText(decoded), title: clean(jp.title), company: clean(typeof org === "string" ? org : org?.name) };
      }
    } catch {
      // not JSON we can read; try the next block
    }
  }
  return null;
}

const JOB_WORDS = /\b(responsibilit\w+|qualifications?|requirements?|you.ll (do|work|be)|about the (role|job|team)|what you.ll)\b/i;

/** The readable text of a page, if it looks like a real posting and not a JavaScript shell or a login wall. */
export function postingFromHtml(html: string): PageDetails | null {
  const ld = jobPostingFromHtml(html);
  if (ld) return ld;
  const text = htmlToText(html).replace(/\s+/g, " ").trim();
  if (text.length < 900 || !JOB_WORDS.test(text)) return null;
  const t = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  return { text, title: clean(t ? htmlToText(t) : undefined) };
}

export async function readPage(url: string): Promise<PageDetails | null> {
  try {
    const html = await safeGet(url);
    return html ? postingFromHtml(html) : null;
  } catch {
    return null;
  }
}
