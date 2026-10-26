import { mockCategories, mockJobs } from "./mock-data";
import type { Job, JobCategory, JobFilters } from "./types";

/**
 * Data-access layer for jobs.
 *
 * Every function is async and returns plain domain objects, so when we hook up
 * Supabase these bodies can be replaced with queries without changing any page
 * or component. Pages must only import from this module (never from
 * `./mock-data`).
 */

function sortNewestFirst(jobs: Job[]): Job[] {
  return [...jobs].sort((a, b) => b.postedAt.localeCompare(a.postedAt));
}

export async function getCategories(): Promise<JobCategory[]> {
  return mockCategories;
}

export async function getCategoryCounts(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const job of mockJobs) {
    counts[job.categorySlug] = (counts[job.categorySlug] ?? 0) + 1;
  }
  return counts;
}

export async function getJobs(filters: JobFilters = {}): Promise<Job[]> {
  const q = filters.q?.trim().toLowerCase();

  const matches = mockJobs.filter((job) => {
    if (filters.category && job.categorySlug !== filters.category) return false;
    if (filters.type && job.employmentType !== filters.type) return false;
    if (filters.mode && job.workMode !== filters.mode) return false;
    if (q) {
      const haystack =
        `${job.title} ${job.company} ${job.summary} ${job.location}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return sortNewestFirst(matches);
}

export async function getFeaturedJobs(limit = 3): Promise<Job[]> {
  return sortNewestFirst(mockJobs.filter((job) => job.featured)).slice(0, limit);
}

export async function getJobBySlug(slug: string): Promise<Job | null> {
  return mockJobs.find((job) => job.slug === slug) ?? null;
}

export async function getAllJobSlugs(): Promise<string[]> {
  return mockJobs.map((job) => job.slug);
}

export async function getRelatedJobs(job: Job, limit = 3): Promise<Job[]> {
  return sortNewestFirst(
    mockJobs.filter((j) => j.categorySlug === job.categorySlug && j.id !== job.id),
  ).slice(0, limit);
}

export * from "./types";
export * from "./format";
