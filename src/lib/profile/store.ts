import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { FIELD_KEYS, flattenProfile, ProfileSchema, type FieldKey, type Profile } from "./schema";

/** CAREER_HUB_PROFILE_PATH overrides the location (used by tests). */
export const DEFAULT_PROFILE_PATH =
  process.env.CAREER_HUB_PROFILE_PATH ?? path.join(process.cwd(), ".data", "profile.json");

export class ProfileError extends Error {
  constructor(
    public code: "missing" | "corrupt" | "invalid",
    message: string,
  ) {
    super(message);
    this.name = "ProfileError";
  }
}

/** Messages name the file and field paths only, never values. */
export async function readProfile(file: string = DEFAULT_PROFILE_PATH): Promise<Profile> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    throw new ProfileError("missing", `Profile file not found at ${file}. Run npm run seed-profile.`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new ProfileError("corrupt", `Profile file at ${file} is not valid JSON.`);
  }
  const parsed = ProfileSchema.safeParse(json);
  if (!parsed.success) {
    const paths = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new ProfileError("invalid", `Profile file at ${file} has the wrong shape at: ${paths}.`);
  }
  return parsed.data;
}

/** Validates first, writes to a temp file, then renames, so a failed write never damages the old file. */
export async function writeProfile(p: Profile, file: string = DEFAULT_PROFILE_PATH): Promise<void> {
  const parsed = ProfileSchema.safeParse(p);
  if (!parsed.success) {
    const paths = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new ProfileError("invalid", `Refusing to write profile: invalid at ${paths}.`);
  }
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(parsed.data, null, 2), { mode: 0o600 });
  await chmod(tmp, 0o600);
  await rename(tmp, file);
}

export function missingFields(p: Profile): FieldKey[] {
  const flat = flattenProfile(p);
  return FIELD_KEYS.filter((k) => !flat[k]);
}
