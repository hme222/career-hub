import { describe, expect, it } from "vitest";
import { reviewProfile } from "./review";
import type { Profile } from "./schema";
import { buildSeedProfile } from "./seed";

const withIdentity = (patch: Partial<Profile["identity"]>): Profile => {
  const p = buildSeedProfile();
  return { ...p, identity: { ...p.identity, ...patch } };
};

describe("reviewProfile", () => {
  it("flags an http link and an unparseable phone as 'fix', by field name, without values", () => {
    const p = withIdentity({ portfolioUrl: "http://leaky-portfolio.example.com", phone: "12" });
    const findings = reviewProfile(p);
    const fixes = findings.filter((f) => f.severity === "fix");
    expect(fixes.map((f) => f.field).sort()).toEqual(["identity.phone", "identity.portfolioUrl"]);
    const text = JSON.stringify(findings);
    expect(text).not.toContain("leaky-portfolio");
    expect(text).not.toContain('"12"');
  });

  it("returns no 'fix' findings for the seeded profile", () => {
    expect(reviewProfile(buildSeedProfile()).filter((f) => f.severity === "fix")).toEqual([]);
  });

  it("flags inconsistent name casing", () => {
    const f = reviewProfile(withIdentity({ firstName: "hillary", lastName: "ESPOSITO" }));
    expect(f.filter((x) => x.severity === "fix").map((x) => x.field)).toEqual(
      expect.arrayContaining(["identity.firstName", "identity.lastName"]),
    );
  });

  it("flags a digit-heavy or joke email as 'consider'", () => {
    const f = reviewProfile(withIdentity({ email: "cutie420xx99@gmail.com" }));
    expect(f.find((x) => x.field === "identity.email")?.severity).toBe("consider");
  });

  it("flags missing LinkedIn and portfolio as 'consider'", () => {
    const f = reviewProfile(withIdentity({ linkedinUrl: "", portfolioUrl: "" }));
    expect(f.filter((x) => x.severity === "consider").map((x) => x.field)).toEqual(
      expect.arrayContaining(["identity.linkedinUrl", "identity.portfolioUrl"]),
    );
  });

  it("names the narrative gap when the newest title is absent from the headline", () => {
    const f = reviewProfile(buildSeedProfile());
    const gap = f.find((x) => x.field === "identity.headline");
    expect(gap?.severity).toBe("consider");
    expect(gap?.message).toMatch(/headline/i);
  });

  it("asks for a headline when there is none", () => {
    const p = buildSeedProfile();
    delete p.identity.headline;
    expect(reviewProfile(p).find((x) => x.field === "identity.headline")?.message).toMatch(/no headline/i);
  });
});
