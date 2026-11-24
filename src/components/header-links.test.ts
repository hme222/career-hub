import { describe, expect, it } from "vitest";
import { headerLinks } from "./header-links";

describe("header links", () => {
  it("hosted mode shows only the hosted nav and a sign-out control", () => {
    const { links, signOut } = headerLinks(true);
    expect(links.map((l) => l.label)).toEqual(["Home", "Profile", "Jobs", "Check", "Ask your hub", "Account"]);
    expect(links.every((l) => l.href === "/h" || l.href.startsWith("/h/"))).toBe(true);
    expect(signOut).toBe(true);
  });

  it("hosted mode never links to owner-only routes", () => {
    const hrefs = headerLinks(true).links.map((l) => l.href);
    expect(hrefs).not.toContain("/jobs");
    expect(hrefs.some((h) => h.startsWith("/#"))).toBe(false);
  });

  it("owner mode is unchanged and has no sign-out", () => {
    const { links, signOut } = headerLinks(false);
    expect(links).toEqual([
      { href: "/jobs", label: "Open roles" },
      { href: "/#mission", label: "Mission" },
      { href: "/#beliefs", label: "Beliefs" },
    ]);
    expect(signOut).toBe(false);
  });
});
