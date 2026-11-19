import { getPostings } from "./postings";
import type { Listing } from "./parse";
import { needsSignIn } from "./saved";
import { rankListings, type ScoreContext } from "./score";

/**
 * Ranks only the listings whose posting could be read, so every score rests on
 * what the job actually asks for. Cached postings are used as they are; a limited
 * number of new ones are read per load (run `npm run read-postings` to read them
 * all). Listings whose posting cannot be read, often because it has closed or
 * the site needs JavaScript, are left out and returned as `unread`.
 */
export async function rankWithPostings(listings: Listing[], makeContext: (postings: Map<string, string>) => ScoreContext) {
  const urls = listings.map((l) => l.url);
  const postings = await getPostings(urls.filter((u) => !needsSignIn(u)));
  const readable = listings.filter((l) => postings.has(l.url));
  const unread = listings.filter((l) => !postings.has(l.url));
  return { ...rankListings(readable, makeContext(postings)), postingsRead: readable.length, unread };
}
