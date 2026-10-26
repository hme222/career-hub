import { mkdtemp, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { flattenProfile, type Profile } from "./schema";
import { missingFields, ProfileError, readProfile, writeProfile } from "./store";

const sample: Profile = {
  identity: {
    firstName: "Ada",
    lastName: "Lovelace",
    email: "ada@example.com",
    phone: "555-0100",
    city: "New York City",
    linkedinUrl: "https://linkedin.com/in/ada",
    portfolioUrl: "https://ada.example.com",
  },
  education: [
    { school: "Rutgers University", degree: "MHA" },
    { school: "Valley Forge Military College", degree: "AS" },
  ],
  experience: [
    { employer: "Old Co", title: "Analyst", start: "2018", end: "2022" },
    { employer: "New Co", title: "Designer", start: "2022" },
  ],
  owner: {},
};

let file: string;
beforeEach(async () => {
  file = path.join(await mkdtemp(path.join(tmpdir(), "profile-")), "profile.json");
});

describe("profile store", () => {
  it("round-trips a profile", async () => {
    await writeProfile(sample, file);
    expect(await readProfile(file)).toEqual(sample);
  });

  it("writes the file with mode 0600", async () => {
    await writeProfile(sample, file);
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it("rejects a missing file with code 'missing'", async () => {
    await expect(readProfile(file)).rejects.toMatchObject({ name: "ProfileError", code: "missing" });
  });

  it("rejects corrupt JSON with code 'corrupt'", async () => {
    await writeFile(file, "{not json");
    await expect(readProfile(file)).rejects.toMatchObject({ code: "corrupt" });
  });

  it("rejects the wrong shape with code 'invalid'", async () => {
    await writeFile(file, JSON.stringify({ identity: {} }));
    await expect(readProfile(file)).rejects.toMatchObject({ code: "invalid" });
  });

  it("rejects an empty file as corrupt", async () => {
    await writeFile(file, "");
    await expect(readProfile(file)).rejects.toMatchObject({ code: "corrupt" });
  });

  it("leaves the previous file byte-identical when a write is invalid", async () => {
    await writeProfile(sample, file);
    const before = await readFile(file);
    const bad = { ...sample, identity: { ...sample.identity, email: 42 } } as unknown as Profile;
    await expect(writeProfile(bad, file)).rejects.toBeInstanceOf(ProfileError);
    expect((await readFile(file)).equals(before)).toBe(true);
  });

  it("never puts profile values in error messages", async () => {
    await writeFile(file, JSON.stringify({ identity: { email: "secret@example.com" } }));
    const err = await readProfile(file).catch((e) => e);
    expect(String(err.message)).not.toContain("secret@example.com");
    expect(String(err.message)).toContain(file);
  });
});

describe("flattenProfile", () => {
  it("derives name, current employer from the open-ended job, and school from first education", () => {
    const flat = flattenProfile(sample);
    expect(flat.fullName).toBe("Ada Lovelace");
    expect(flat.currentEmployer).toBe("New Co");
    expect(flat.currentTitle).toBe("Designer");
    expect(flat.school).toBe("Rutgers University");
    expect(flat.degree).toBe("MHA");
  });

  it("falls back to the first job when none is open-ended", () => {
    const p = { ...sample, experience: [sample.experience[0]] };
    expect(flattenProfile(p).currentEmployer).toBe("Old Co");
  });
});

describe("missingFields", () => {
  it("lists private fields the owner has not supplied", () => {
    const missing = missingFields(sample);
    expect(missing).toContain("streetAddress");
    expect(missing).toContain("workAuthorization");
    expect(missing).not.toContain("email");
  });

  it("drops a field once it is supplied", () => {
    const p = { ...sample, owner: { streetAddress: "1 Main St" } };
    expect(missingFields(p)).not.toContain("streetAddress");
  });
});
