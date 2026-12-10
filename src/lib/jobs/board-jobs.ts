import { createHash } from "node:crypto";
import { isAggregatorUrl, type Listing, type RoleFamily } from "@/lib/discovery/parse";
import { summarizePosting } from "./posting-summary";
import type { Job, JobCategory } from "./types";

/** The three role families the hub reads, as the board's areas. */
export const FAMILY_CATEGORIES: Record<RoleFamily, JobCategory> = {
  "Digital Product Designer": {
    slug: "digital-product-design",
    name: "Digital Product Designer",
    description: "Product, UX/UI and visual design roles.",
  },
  "UX Researcher": {
    slug: "ux-research",
    name: "UX Researcher",
    description: "User research and insights roles.",
  },
  "UX Engineer": {
    slug: "ux-engineering",
    name: "UX Engineer",
    description: "Design engineering and front-end UX roles.",
  },
  "Bridge role": {
    slug: "bridge-roles",
    name: "Bridge role",
    description: "Adjacent roles: instructional design, training, enablement, research or design operations, clinical operations.",
  },
};

/** The public board's areas are the three target roles; bridge roles are shown on the private dashboard only. */
export const CATEGORIES: JobCategory[] = Object.values(FAMILY_CATEGORIES).filter((c) => c.slug !== "bridge-roles");

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

/** The board writes places as hashtags ("#remote #US", "#NewYorkCity, NY"); show them as plain text. */
export function tidyLocation(raw: string): string | undefined {
  const t = raw.replace(/#/g, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/\s+/g, " ").trim();
  if (!t) return undefined;
  if (/^remote\b/i.test(t)) return ["Remote", ...t.split(" ").slice(1)].join(" · ");
  return t;
}

/** One board listing as a Job. Only facts the board gave. */
export function listingToJob(l: Listing, postingText?: string | null, originalUrl?: string): Job {
  const posted = summarizePosting(postingText);
  const hash = createHash("sha1").update(l.url).digest("hex").slice(0, 6);
  const slug = `${slugify(`${l.title} ${l.company}`).slice(0, 70)}-${hash}`;
  return {
    id: slug,
    slug,
    title: l.title,
    company: l.company || "Company not listed",
    categorySlug: FAMILY_CATEGORIES[l.family].slug,
    workMode: /^#?remote\b/i.test(l.location.trim()) ? "remote" : undefined,
    location: tidyLocation(l.location),
    pay: l.pay ?? posted.pay,
    summary: posted.summary,
    experience: posted.experience,
    postingRead: Boolean(postingText),
    postedAt: l.emailDate.slice(0, 10),
    applyUrl: [originalUrl, l.url].find((u) => u && !isAggregatorUrl(u)),
    source: l.source,
  };
}

/** Each role with the posting text it was read from (empty when unread). The text never goes on `Job`, so public pages cannot show it. */
export function listingsToJobsWithText(
  listings: Listing[],
  texts: Map<string, string> = new Map(),
  originals: Map<string, string> = new Map(),
): { job: Job; text: string }[] {
  const rows = listings.map((l) => {
    const original = originals.get(l.url);
    // Prefer the original posting's own text; fall back to the board copy of the same posting.
    const text = (original && texts.get(original)) || texts.get(l.url) || "";
    return { job: listingToJob(l, text || null, original), text };
  });
  const seen = new Set<string>();
  return rows.filter((r) => !seen.has(r.job.slug) && seen.add(r.job.slug));
}

export function listingsToJobs(listings: Listing[], texts: Map<string, string> = new Map(), originals: Map<string, string> = new Map()): Job[] {
  return listingsToJobsWithText(listings, texts, originals).map((r) => r.job);
}
