import { execFile } from "node:child_process";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { parseApplications, summarize } from "../src/lib/dashboard/linkedin-applications";

/**
 * Usage: npm run import-linkedin -- "/path/to/LinkedInDataExport.zip"
 * Reads only Jobs/Job Applications.csv from the export, straight out of the zip
 * (nothing is unpacked to disk), keeps date, company and title, and writes
 * .data/linkedin-applications.json. Messages, connections and the rest of the
 * export are never opened.
 */
const zip = process.argv[2];
if (!zip) {
  console.error('Usage: npm run import-linkedin -- "/path/to/LinkedInDataExport.zip"');
  process.exit(1);
}

async function main(): Promise<void> {
  const { stdout } = await promisify(execFile)("unzip", ["-p", zip, "Jobs/Job Applications.csv"], { maxBuffer: 64 * 1024 * 1024 });
  const apps = parseApplications(stdout);
  const out = path.join(process.cwd(), ".data", "linkedin-applications.json");
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify(apps), { mode: 0o600 });
  await chmod(out, 0o600);
  const s = summarize(apps, new Date().toISOString().slice(0, 10));
  console.log(`Saved ${s.total} applications (${s.thisYear} this year, ${s.last90} in the last 90 days) to .data/linkedin-applications.json`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
