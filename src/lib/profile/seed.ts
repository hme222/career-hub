import { access } from "node:fs/promises";
import { type FieldKey, type Profile } from "./schema";
import { DEFAULT_PROFILE_PATH, missingFields, writeProfile } from "./store";

/**
 * Facts taken from application-docs/build_application.py. The resume keeps the
 * bullet text; this holds facts only. Links are stored as https URLs (the
 * resume prints them without the scheme, which forms reject).
 */
export function buildSeedProfile(): Profile {
  return {
    identity: {
      firstName: "Hillary",
      lastName: "Esposito",
      email: "espositohillary@gmail.com",
      phone: "908-616-2712",
      city: "New York City",
      linkedinUrl: "https://linkedin.com/in/hillaryesposito",
      portfolioUrl: "https://www.hillaryesposito.com",
      headline: "Digital Product Designer | Healthcare UX Research & Service Design",
    },
    skills: [
      "user research", "interviews", "usability testing", "surveys", "service blueprints",
      "journey maps", "personas", "design systems", "human-centered design", "WCAG 2.2 AA",
      "VoiceOver", "Figma", "FigJam", "Mural", "UserTesting", "Jira", "Confluence",
      "Epic", "HIPAA", "Lean Six Sigma", "React",
    ],
    education: [
      { school: "Rutgers University", degree: "MHA" },
      { school: "Rutgers University", degree: "BS", fieldOfStudy: "Public Health" },
      { school: "Valley Forge Military College", degree: "AS" },
    ],
    experience: [
      { employer: "Independent Healthcare UX Study", title: "UX Researcher", start: "2026" },
      { employer: "NJ Army National Guard", title: "Commissioned Officer, Medical Logistics & Company Leadership", start: "2013", end: "Jan 2026" },
      { employer: "Memorial Sloan Kettering Cancer Center", title: "Training Facilitator", start: "2022", end: "2024" },
      { employer: "Memorial Sloan Kettering Cancer Center", title: "Administrative Assistant / Office Coordinator", start: "2018", end: "2022" },
    ],
    owner: {},
  };
}

export async function seedProfile(opts: { file?: string; force?: boolean } = {}): Promise<{ written: string; missing: FieldKey[] }> {
  const file = opts.file ?? DEFAULT_PROFILE_PATH;
  const exists = await access(file).then(() => true, () => false);
  if (exists && !opts.force) throw new Error(`Profile already exists at ${file}. Use --force to overwrite.`);
  const profile = buildSeedProfile();
  await writeProfile(profile, file);
  return { written: file, missing: missingFields(profile) };
}
