import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const signedIn = vi.fn();
vi.mock("@/lib/dashboard/session", () => ({ isOwnerSignedIn: () => signedIn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

let file: string;
let actions: typeof import("./actions");
let store: typeof import("@/lib/profile/store");

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

beforeEach(async () => {
  file = path.join(await mkdtemp(path.join(tmpdir(), "actions-")), "profile.json");
  vi.stubEnv("CAREER_HUB_PROFILE_PATH", file);
  vi.resetModules();
  store = await import("@/lib/profile/store");
  actions = await import("./actions");
  const { seedProfile } = await import("@/lib/profile/seed");
  await seedProfile({ file });
  signedIn.mockReset();
});

describe("profile actions: authorization", () => {
  it("refuses both actions when not signed in and leaves the file unchanged", async () => {
    signedIn.mockResolvedValue(false);
    const before = await readFile(file);
    await expect(actions.saveStandardFields(form({ city: "Evil City" }))).rejects.toThrow(/not authorized/i);
    await expect(actions.saveOwnerFields(form({ streetAddress: "9 Evil St" }))).rejects.toThrow(/not authorized/i);
    expect((await readFile(file)).equals(before)).toBe(true);
  });
});

describe("profile actions: signed in", () => {
  beforeEach(() => signedIn.mockResolvedValue(true));

  it("saves private owner fields to a 0600 file", async () => {
    await actions.saveOwnerFields(form({ streetAddress: "1 Main St", postalCode: "10001", graduationDate: "May 2019" }));
    const p = await store.readProfile(file);
    expect(p.owner.streetAddress).toBe("1 Main St");
    expect(p.owner.postalCode).toBe("10001");
    expect(p.education[0].graduationDate).toBe("May 2019");
    expect((await stat(file)).mode & 0o777).toBe(0o600);
  });

  it("clears an owner field when it is submitted blank", async () => {
    await actions.saveOwnerFields(form({ streetAddress: "1 Main St" }));
    await actions.saveOwnerFields(form({ streetAddress: "  " }));
    expect((await store.readProfile(file)).owner.streetAddress).toBeUndefined();
  });

  it("saves standard fields", async () => {
    await actions.saveStandardFields(form({ city: "Brooklyn", headline: "Product Designer", fieldOfStudy: "Health Administration" }));
    const p = await store.readProfile(file);
    expect(p.identity.city).toBe("Brooklyn");
    expect(p.identity.headline).toBe("Product Designer");
    expect(p.education[0].fieldOfStudy).toBe("Health Administration");
  });

  it("ignores private fields posted to the standard action and standard fields posted to the owner action", async () => {
    await actions.saveStandardFields(form({ city: "Queens", streetAddress: "Sneaky St" }));
    await actions.saveOwnerFields(form({ streetAddress: "Real St", email: "attacker@example.com" }));
    const p = await store.readProfile(file);
    expect(p.owner.streetAddress).toBe("Real St");
    expect(p.identity.email).not.toBe("attacker@example.com");
    expect(p.identity.city).toBe("Queens");
  });

  it("rejects absurdly long values without writing", async () => {
    const before = await readFile(file);
    await expect(actions.saveStandardFields(form({ city: "x".repeat(5000) }))).rejects.toThrow(/too long/i);
    expect((await readFile(file)).equals(before)).toBe(true);
  });

  it("does not echo submitted values in error messages", async () => {
    const err = await actions.saveStandardFields(form({ city: "secret-city-".repeat(100) })).catch((e) => e);
    expect(String(err.message)).not.toContain("secret-city");
  });
});

describe("profile actions: saveProfile (one form)", () => {
  it("refuses when not signed in", async () => {
    signedIn.mockResolvedValue(false);
    await expect(actions.saveProfile(form({ city: "X", streetAddress: "Y" }))).rejects.toThrow(/not authorized/i);
  });

  it("saves standard and private fields from a single submit", async () => {
    signedIn.mockResolvedValue(true);
    await actions.saveProfile(form({ city: "Queens", fieldOfStudy: "Health Administration", streetAddress: "2 Main St", graduationDate: "May 2019" }));
    const p = await store.readProfile(file);
    expect(p.identity.city).toBe("Queens");
    expect(p.owner.streetAddress).toBe("2 Main St");
    expect(p.education[0].fieldOfStudy).toBe("Health Administration");
    expect(p.education[0].graduationDate).toBe("May 2019");
  });
});
