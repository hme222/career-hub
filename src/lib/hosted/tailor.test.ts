import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PipelineRecord } from "@/lib/jobs/types";
import type { Profile } from "@/lib/profile/schema";
import { emptyProfile } from "./profile";
import { suggestTailoring } from "./tailor";

const profile: Profile = {
  ...emptyProfile("a@b.co"),
  skills: ["Figma", "Service Blueprints", "Journey Maps", "WCAG 2.2 AA"],
};
const rec = (description?: string): PipelineRecord => ({
  id: 1,
  title: "Designer",
  company: "Co",
  employerDomain: "",
  postingUrl: "",
  source: "manual",
  stage: "saved",
  jobKey: "k1",
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  description,
});
const POSTING = "Requirements\nExperience with service design.\nKnowledge of accessibility.\nExperience with kubernetes.";

describe("suggestTailoring", () => {
  it("pairs a posting term with the friend's own wording for the same work", () => {
    const out = suggestTailoring(profile, rec(POSTING));
    expect(out.addWording).toContainEqual({ posting: "service design", yours: "Service Blueprints" });
    expect(out.addWording).toContainEqual({ posting: "accessibility", yours: "WCAG 2.2 AA" });
  });

  it("only ever uses text that exists in the friend's profile as yours", () => {
    const own = new Set([...(profile.skills ?? []), ...profile.experience.map((e) => e.title)]);
    const out = suggestTailoring(profile, rec(POSTING));
    expect(out.addWording.length).toBeGreaterThan(0);
    for (const pair of out.addWording) expect(own.has(pair.yours)).toBe(true);
  });

  it("lists an unsupported requirement only in gaps, never in addWording", () => {
    const out = suggestTailoring(profile, rec(POSTING));
    expect(out.gaps.join(" ")).toMatch(/kubernetes/i);
    expect(JSON.stringify(out.addWording)).not.toMatch(/kubernetes/i);
  });

  it("returns a missing-text note for an empty or blank description", () => {
    for (const d of [undefined, "", "   \n "]) {
      const out = suggestTailoring(profile, rec(d));
      expect(out.addWording).toEqual([]);
      expect(out.gaps).toEqual([]);
      expect(out.notes.join(" ")).toMatch(/posting text is missing/i);
    }
  });

  it("gives the same output, in the same order, for the same input", () => {
    expect(suggestTailoring(profile, rec(POSTING))).toEqual(suggestTailoring(profile, rec(POSTING)));
  });

  it("imports no model, network, store or file-system code", () => {
    const src = readFileSync(join(__dirname, "tailor.ts"), "utf8");
    const imports = [...src.matchAll(/from\s+["']([^"']+)["']/g)].map((m) => m[1]);
    expect(imports.toSorted()).toEqual(["@/lib/fit/check", "@/lib/jobs/types", "@/lib/profile/schema"]);
    expect(src).not.toMatch(/\bfetch\(|import\(/);
  });
});
