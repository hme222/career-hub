import { mkdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { openPipeline } from "../src/lib/jobs/pipeline";
import { siteStats } from "../src/lib/jobs/site-stats";

/**
 * Usage: npm run export-site-stats
 * Writes four public-safe numbers (applications this year, applications in the
 * last 30 days, the year, today's date) to the portfolio repo's
 * my-app/src/data/jobSearch.json. Override the location with PORTFOLIO_DIR.
 * Nothing from any individual job is written.
 */
const PORTFOLIO = process.env.PORTFOLIO_DIR ?? path.join(os.homedir(), "Documents", "portfolio_github", "hme222.github.io");

async function main(): Promise<void> {
  const db = openPipeline();
  const jobs = db.list();
  db.close();
  const stats = siteStats(jobs, new Date().toISOString().slice(0, 10));
  const out = path.join(PORTFOLIO, "my-app", "src", "data", "jobSearch.json");
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, `${JSON.stringify(stats, null, 2)}\n`);
  console.log(`Wrote ${out}\n${JSON.stringify(stats)}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
