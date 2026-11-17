import { getPostings } from "./postings";
import type { Listing } from "./parse";
import { rankListings, type ScoreContext } from "./score";

/**
 * Ranks listings with posting text where it can be read. A first pass without
 * any posting text picks the most promising full-time listings; their postings
 * are read (cached for a week, a limited number fetched per load), and the final
 * ranking uses what was read. Listings whose posting cannot be read are scored
 * from the title and say so.
 */
export async function rankWithPostings(listings: Listing[], makeContext: (postings: Map<string, string>) => ScoreContext) {
  const first = rankListings(listings, makeContext(new Map()));
  const urls = first.all
    .filter((s) => !s.alreadyApplied && s.employment === "full-time")
    .toSorted((a, b) => b.score - a.score || b.fit - a.fit)
    .map((s) => s.url)
    .slice(0, 60);
  const postings = await getPostings(urls);
  return { ...rankListings(listings, makeContext(postings)), postingsRead: postings.size };
}
