import { existsSync } from "node:fs";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildSeedProfile, seedProfile } from "./seed";
import { readProfile } from "./store";

// application-docs/ is personal and untracked (.gitignore), so the resume script exists only on the
// owner's machine. The checks against it run there and are skipped anywhere the file is absent.
const resumePath = path.join(process.cwd(), "application-docs", "build_application.py");
const noResume = !existsSync(resumePath);
const resumeText = noResume ? Promise.resolve("") : readFile(resumePath, "utf8");
const bare = (url: string) => url.replace(/^https?:\/\//, "");

describe("buildSeedProfile", () => {
  it.skipIf(noResume)("only uses facts that still appear verbatim in the resume script", async () => {
    const text = await resumeText;
    const p = buildSeedProfile();
    for (const v of [
      p.identity.city,
      ...p.education.map((e) => e.school),
      ...p.experience.map((e) => e.employer),
    ]) {
      expect(text, `missing in resume: ${v}`).toContain(v);
    }
  });

  it.skipIf(noResume)("has no hardcoded copy of the contact details the script now reads from the exported facts", async () => {
    const text = await resumeText;
    const p = buildSeedProfile();
    // The portfolio URL also appears in the cover letter prose, so only contact-line-only values are checked.
    for (const v of [p.identity.email, p.identity.phone, bare(p.identity.linkedinUrl)]) {
      expect(text, `hardcoded in resume script: ${v}`).not.toContain(v);
    }
  });

  it.skipIf(noResume)("seeds a headline and skills that appear in the resume script", async () => {
    const text = (await resumeText).toLowerCase();
    const p = buildSeedProfile();
    expect(p.identity.headline).toBeTruthy();
    expect(text).toContain(p.identity.headline!.toLowerCase());
    expect((p.skills ?? []).length).toBeGreaterThan(5);
    for (const skill of p.skills ?? []) expect(text, `skill not in resume: ${skill}`).toContain(skill.toLowerCase());
  });

  it("leaves every owner-supplied field empty", () => {
    const owner = buildSeedProfile().owner;
    expect(Object.values(owner).filter((v) => v !== undefined)).toEqual([]);
  });

  it("stores links as https URLs", () => {
    const p = buildSeedProfile();
    expect(p.identity.portfolioUrl).toMatch(/^https:\/\//);
    expect(p.identity.linkedinUrl).toMatch(/^https:\/\//);
  });
});

describe("seedProfile", () => {
  it("writes the seed, then refuses to overwrite without force", async () => {
    const file = path.join(await mkdtemp(path.join(tmpdir(), "seed-")), "profile.json");
    await seedProfile({ file });
    expect((await readProfile(file)).identity.firstName).toBe("Hillary");
    await expect(seedProfile({ file })).rejects.toThrow(/already exists/);
    await expect(seedProfile({ file, force: true })).resolves.toBeDefined();
  });

  it("returns key names only, never values", async () => {
    const file = path.join(await mkdtemp(path.join(tmpdir(), "seed-")), "profile.json");
    const out = await seedProfile({ file });
    expect(JSON.stringify(out)).not.toContain("@");
    expect(out.missing).toContain("streetAddress");
  });
});
