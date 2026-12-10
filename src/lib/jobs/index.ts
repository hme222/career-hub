import { getBoardListings, resolveOriginalLinks } from "@/lib/discovery/board";
import { getPostings } from "@/lib/discovery/postings";
import { CATEGORIES, listingsToJobsWithText } from "./board-jobs";
import { isPostingExpired } from "./constants";
import type { Job, JobCategory, JobFilters } from "./types";

/**
 * Data-access layer for the Open roles board. The roles are the real ones the
 * hub reads from the UX Jobs board (cached on this Mac, refreshed every six
 * hours). Pages must only import from this module. The roles depend on the
 * clock and the network, so each page calls `connection()` before reading
 * them (this module stays free of Next.js imports for the MCP server).
 */

async function loadBoard(): Promise<{ job: Job; text: string }[]> {
  try {
    const { listings } = await getBoardListings();
    // Posting text is cached on this Mac for a week; unread postings are fetched a few at a time and picked up on later loads.
    const originals = await resolveOriginalLinks(listings.map((l) => l.url)).catch(() => new Map<string, string>());
    const urls = listings.flatMap((l) => [originals.get(l.url), l.url].filter((u): u is string => Boolean(u)));
    const texts = await getPostings(urls, { max: 70, budgetMs: 8000 }).catch(() => new Map<string, string>());
    const today = new Date().toISOString().slice(0, 10);
    // Roles posted more than 30 days ago are left off the board.
    return listingsToJobsWithText(listings, texts, originals)
      .toSorted((a, b) => b.job.postedAt.localeCompare(a.job.postedAt))
      .filter((r) => !isPostingExpired(r.job.postedAt, today));
  } catch {
    return [];
  }
}

async function allJobs(): Promise<Job[]> {
  return (await loadBoard()).map((r) => r.job);
}

/**
 * Roles with their posting text, for scoring against the owner's profile only. Never pass `text` to a
 * public page or to the browser; callers keep it on the server and show only a score and reasons.
 */
export async function getJobsWithText(filters: JobFilters = {}): Promise<{ job: Job; text: string }[]> {
  return (await loadBoard()).filter((r) => matchesFilters(r.job, filters));
}

export async function getCategories(): Promise<JobCategory[]> {
  return CATEGORIES;
}

export async function getCategoryCounts(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const job of await allJobs()) {
    counts[job.categorySlug] = (counts[job.categorySlug] ?? 0) + 1;
  }
  return counts;
}

function matchesFilters(job: Job, filters: JobFilters): boolean {
  const q = filters.q?.trim().toLowerCase();
  if (filters.category && job.categorySlug !== filters.category) return false;
  if (filters.type && job.employmentType !== filters.type) return false;
  if (filters.mode && job.workMode !== filters.mode) return false;
  if (q) {
    const haystack = `${job.title} ${job.company} ${job.location ?? ""}`.toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  return true;
}

export async function getJobs(filters: JobFilters = {}): Promise<Job[]> {
  return (await allJobs()).filter((job) => matchesFilters(job, filters));
}

export async function getFeaturedJobs(limit = 3): Promise<Job[]> {
  return (await allJobs()).slice(0, limit);
}

export async function getJobBySlug(slug: string): Promise<Job | null> {
  return (await allJobs()).find((job) => job.slug === slug) ?? null;
}

export async function getRelatedJobs(job: Job, limit = 3): Promise<Job[]> {
  return (await allJobs())
    .filter((j) => j.categorySlug === job.categorySlug && j.id !== job.id)
    .slice(0, limit);
}

export * from "./types";
export * from "./format";
