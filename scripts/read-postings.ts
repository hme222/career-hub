import { getDiscoveredJobs } from "../src/lib/dashboard/gmail";
import { getPostings } from "../src/lib/discovery/postings";

/**
 * Usage: npm run read-postings
 * Reads the posting behind every discovered listing (public job-board APIs
 * first, then the page itself) and caches the text in .data/postings.json, so
 * the dashboard can rate each job from what it actually asks for. Slow the
 * first time; later runs only read what is new or stale.
 */
async function main(): Promise<void> {
  const d = await getDiscoveredJobs();
  const urls = d.jobs.map((j) => j.url);
  console.log(`${urls.length} listings found. Reading postings...`);
  const read = await getPostings(urls, {
    max: Infinity,
    budgetMs: 15 * 60_000,
    concurrency: 8,
    onProgress: (done, total) => {
      if (done % 20 === 0 || done === total) console.log(`  ${done}/${total}`);
    },
  });
  const unread = d.jobs.filter((j) => !read.has(j.url));
  console.log(`Read ${read.size} of ${urls.length}. Could not read ${unread.length}.`);
  const hosts = new Map<string, number>();
  for (const j of unread) {
    const h = new URL(j.url).hostname.replace(/^www\./, "");
    hosts.set(h, (hosts.get(h) ?? 0) + 1);
  }
  console.log("Unreadable by site:", [...hosts.entries()].toSorted((a, b) => b[1] - a[1]).slice(0, 15).map(([h, n]) => `${h} (${n})`).join(", "));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
