import { readdir, rm, stat } from "node:fs/promises";
import path from "node:path";

/** Files the hub owns under .data/. The Google token lives in the Keychain and is not touched here. */
const PURGE_FILES = [/^profile\.json$/, /^profile-facts\.json$/, /^jobs\.sqlite(-wal|-shm)?$/, /^audit\.log$/, /^linkedin-applications\.json$/, /^portfolio-daily\.json$/, /^postings\.json$/, /^programs\.json$/, /^chats\.json$/, /^ux-board\.json$/];

export async function purgeData(opts: { dir?: string; confirm: boolean }): Promise<string[]> {
  if (opts.confirm !== true) throw new Error("Refusing to purge without confirm: true.");
  const dir = opts.dir ?? path.join(process.cwd(), ".data");
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const removed: string[] = [];
  for (const name of names) {
    if (!PURGE_FILES.some((re) => re.test(name))) continue;
    const full = path.join(dir, name);
    if (!(await stat(full)).isFile()) continue;
    await rm(full);
    removed.push(name);
  }
  return removed;
}
