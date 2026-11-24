import { describe, expect, it } from "vitest";
import type { PipelineRecord } from "@/lib/jobs/types";
import { emptyProfile } from "./profile";
import { rankRoles } from "./rank";

const profile = { ...emptyProfile("a@b.co"), skills: ["figma", "user research", "accessibility"], experience: [] };
const rec = (o: Partial<PipelineRecord> & { id: number }): PipelineRecord => ({
  title: "Designer",
  company: "Co",
  employerDomain: "",
  postingUrl: "",
  source: "manual",
  stage: "saved",
  jobKey: `k${o.id}`,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  ...o,
});
const GOOD = "Requirements\nExperience with Figma.\nExperience with user research.\nKnowledge of accessibility.";
const WEAK = "Requirements\nExperience with Figma.\nExperience with kubernetes.\nExperience with terraform.\nExperience with python.";

describe("rankRoles", () => {
  it("ranks the role the profile mostly meets above one it barely meets", () => {
    const out = rankRoles(profile, [rec({ id: 1, description: WEAK }), rec({ id: 2, description: GOOD })]);
    expect(out.map((r) => r.record.id)).toEqual([2, 1]);
    expect(out[0].score).toBeGreaterThan(out[1].score);
  });

  it("names matched requirements in reasons and missing ones in gaps", () => {
    const [r] = rankRoles(profile, [rec({ id: 1, description: WEAK })]);
    expect(r.reasons.join(" ")).toMatch(/figma/i);
    expect(r.gaps.join(" ")).toMatch(/kubernetes/i);
  });

  it("only ranks saved and fit-checked roles", () => {
    const stages = ["saved", "fit-checked", "applied", "replied", "interview", "offer", "closed"] as const;
    const out = rankRoles(profile, stages.map((stage, i) => rec({ id: i + 1, stage, description: GOOD })));
    expect(out.map((r) => r.record.stage).toSorted()).toEqual(["fit-checked", "saved"]);
  });

  it("orders equal scores by newer updatedAt", () => {
    const out = rankRoles(profile, [
      rec({ id: 1, description: GOOD, updatedAt: "2026-11-01T00:00:00.000Z" }),
      rec({ id: 2, description: GOOD, updatedAt: "2026-11-10T00:00:00.000Z" }),
    ]);
    expect(out.map((r) => r.record.id)).toEqual([2, 1]);
  });

  it("returns [] for an empty pipeline", () => {
    expect(rankRoles(profile, [])).toEqual([]);
  });

  it("gives an empty description a low score and a missing-text gap", () => {
    const out = rankRoles(profile, [rec({ id: 1 }), rec({ id: 2, description: "   " }), rec({ id: 3, description: GOOD })]);
    expect(out[0].record.id).toBe(3);
    for (const r of out.slice(1)) {
      expect(r.score).toBe(0);
      expect(r.reasons).toEqual([]);
      expect(r.gaps.join(" ")).toMatch(/posting text is missing/i);
    }
  });

  it("is deterministic and does not mutate its input", () => {
    const input = [rec({ id: 1, description: GOOD }), rec({ id: 2, description: GOOD }), rec({ id: 3, description: WEAK })];
    const copy = structuredClone(input);
    const a = rankRoles(profile, input);
    expect(rankRoles(profile, input.toReversed())).toEqual(a);
    expect(input).toEqual(copy);
  });

  it("builds reasons and gaps only from that record's own posting", () => {
    const out = rankRoles(profile, [
      rec({ id: 1, title: "Alpha", company: "Zeta Corp", description: "Experience with kubernetes.", notes: "secret-note" }),
      rec({ id: 2, title: "Beta", company: "Other", description: GOOD }),
    ]);
    const second = out.find((r) => r.record.id === 2)!;
    const text = [...second.reasons, ...second.gaps].join(" ").toLowerCase();
    for (const leak of ["kubernetes", "alpha", "zeta", "secret-note"]) expect(text).not.toContain(leak);
    expect(JSON.stringify(out.find((r) => r.record.id === 1))).not.toContain("a@b.co");
  });
});
