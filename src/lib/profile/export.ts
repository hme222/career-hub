import { chmod, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { flattenProfile, type Profile } from "./schema";
import { readProfile } from "./store";

export const DEFAULT_FACTS_PATH = path.join(process.cwd(), ".data", "profile-facts.json");

export type StandardFacts = {
  fullName: string;
  city: string;
  phone: string;
  email: string;
  portfolioUrl: string;
  linkedinUrl: string;
};

/** Standard-tier facts only; the resume script reads this file, never the profile store. */
export function exportStandardFacts(p: Profile): StandardFacts {
  const f = flattenProfile(p);
  return {
    fullName: f.fullName ?? "",
    city: f.city ?? "",
    phone: f.phone ?? "",
    email: f.email ?? "",
    portfolioUrl: f.portfolioUrl ?? "",
    linkedinUrl: f.linkedinUrl ?? "",
  };
}

export async function writeStandardFacts(p: Profile, file: string = DEFAULT_FACTS_PATH): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(exportStandardFacts(p), null, 2), { mode: 0o600 });
  await chmod(file, 0o600);
}

export async function exportFromStore(): Promise<void> {
  await writeStandardFacts(await readProfile());
}
