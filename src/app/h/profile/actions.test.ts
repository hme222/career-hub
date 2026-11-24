import { beforeEach, describe, expect, it, vi } from "vitest";
import { memoryStores } from "@/lib/stores/memory";
import type { Stores } from "@/lib/stores/types";

const h = vi.hoisted(() => ({ stores: null as unknown as Stores, user: null as { id: string; email: string } | null }));
vi.mock("@/lib/hosted/auth", () => ({
  requireUser: async () => {
    if (!h.user) throw new Error("REDIRECT /sign-in");
    return h.user;
  },
  supabaseServer: async () => ({}),
}));
vi.mock("@/lib/stores/supabase", () => ({ supabaseStores: () => h.stores }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import { saveProfile } from "./actions";

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  h.stores = memoryStores();
  h.user = { id: "user-1", email: "friend@example.test" };
});

describe("hosted profile action", () => {
  it("requires a signed-in user before touching anything", async () => {
    h.user = null;
    await expect(saveProfile(null, form({ city: "Queens" }))).rejects.toThrow(/REDIRECT \/sign-in/);
    expect(await h.stores.profile.get("user-1")).toBeNull();
  });

  it("saves identity, education, experience and skills, starting from the session email", async () => {
    const r = await saveProfile(
      null,
      form({
        firstName: "Sam",
        lastName: "Rivera",
        city: "Queens",
        headline: "Product designer",
        school: "State U",
        degree: "BA",
        fieldOfStudy: "Design",
        exp0Employer: "Acme",
        exp0Title: "Designer",
        exp0Start: "2021",
        exp1Employer: "",
        skills: "Figma, user research\nFigma",
      }),
    );
    expect(r).toEqual({ status: "saved", message: "Saved." });
    const p = (await h.stores.profile.get("user-1"))!;
    expect(p.identity.email).toBe("friend@example.test");
    expect(p.identity.firstName).toBe("Sam");
    expect(p.identity.headline).toBe("Product designer");
    expect(p.education).toEqual([{ school: "State U", degree: "BA", fieldOfStudy: "Design" }]);
    expect(p.experience).toEqual([{ employer: "Acme", title: "Designer", start: "2021", end: undefined, location: undefined }]);
    expect(p.skills).toEqual(["Figma", "user research"]);
  });

  it("ignores extra form keys (streetAddress, user_id, owner fields) and saves owner as {}", async () => {
    await saveProfile(null, form({ city: "Queens", streetAddress: "9 Evil St", user_id: "someone-else", salaryExpectation: "1", workAuthorization: "yes", "owner.postalCode": "10001" }));
    const mine = (await h.stores.profile.get("user-1"))!;
    expect(mine.owner).toEqual({});
    expect(JSON.stringify(mine)).not.toContain("Evil");
    expect(await h.stores.profile.get("someone-else")).toBeNull();
  });

  it("leaves unposted sections alone and does not touch another user's profile", async () => {
    await saveProfile(null, form({ firstName: "Sam", skills: "Figma" }));
    await saveProfile(null, form({ city: "Queens" }));
    const p = (await h.stores.profile.get("user-1"))!;
    expect(p.identity.firstName).toBe("Sam");
    expect(p.skills).toEqual(["Figma"]);
    h.user = { id: "user-2", email: "other@example.test" };
    expect(await h.stores.profile.get("user-2")).toBeNull();
  });

  it("throws a message naming the key, not the value, for an over-long value, and writes nothing", async () => {
    const err = await saveProfile(null, form({ city: "secret-city-".repeat(100) })).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/city/);
    expect((err as Error).message).not.toContain("secret-city");
    expect(await h.stores.profile.get("user-1")).toBeNull();
  });

  it("returns a fixable message for a half-filled experience row", async () => {
    const r = await saveProfile(null, form({ exp0Employer: "Acme" }));
    expect(r?.status).toBe("error");
    expect(r?.message).toMatch(/row 1/);
    expect(await h.stores.profile.get("user-1")).toBeNull();
  });
});
