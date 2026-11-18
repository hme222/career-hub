import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { parseSavedJobs } from "../src/lib/dashboard/linkedin-saved";
import { openPipeline } from "../src/lib/jobs/pipeline";

/**
 * Usage: npm run import-linkedin-saved -- "/path/to/LinkedInDataExport.zip" [first-year]
 * Reads only Jobs/Saved Jobs.csv, straight out of the zip, and adds each job
 * saved in or after first-year (default: this year) to the pipeline as
 * "saved". A job already in the pipeline (same company and title) is skipped.
 * Nothing is applied to or sent.
 */
const zip = process.argv[2];
const since = Number(process.argv[3] ?? new Date().getFullYear());
if (!zip) {
  console.error('Usage: npm run import-linkedin-saved -- "/path/to/LinkedInDataExport.zip" [first-year]');
  process.exit(1);
}

async function main(): Promise<void> {
  const { stdout } = await promisify(execFile)("unzip", ["-p", zip, "Jobs/Saved Jobs.csv"], { maxBuffer: 64 * 1024 * 1024 });
  const jobs = parseSavedJobs(stdout).filter((j) => Number(j.savedOn.slice(0, 4)) >= since);
  const db = openPipeline();
  let added = 0;
  let skipped = 0;
  try {
    for (const j of jobs) {
      if (db.findByKey({ company: j.company, title: j.title, url: j.url })) {
        skipped++;
        continue;
      }
      db.add({
        title: j.title,
        company: j.company,
        employerDomain: "",
        postingUrl: j.url,
        source: "site",
        stage: "saved",
        notes: `Saved on LinkedIn ${j.savedOn}. Not applied. Posting not read yet; employer domain not confirmed.`,
      });
      added++;
    }
  } finally {
    db.close();
  }
  console.log(`Read ${jobs.length} jobs saved since ${since}: added ${added} to the pipeline as Saved, skipped ${skipped} already there.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
