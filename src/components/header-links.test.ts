import { describe, expect, it } from "vitest";
import { headerLinks, showHostedControls } from "./header-links";

describe("hosted controls on signed-out pages", () => {
  it("hides links and Sign out on /sign-in and the auth callback, and before the path is known", () => {
    for (const p of ["/sign-in", "/sign-in/", "/auth/callback", null]) expect(showHostedControls(p), String(p)).toBe(false);
  });
  it("shows them on hub pages", () => {
    for (const p of ["/h", "/h/jobs/3", "/h/account"]) expect(showHostedControls(p), p).toBe(true);
  });
});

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

  it("owner mode leads with My hub (the dashboard) and has no sign-out", () => {
    const { links, signOut } = headerLinks(false);
    expect(links).toEqual([
      { href: "/dashboard", label: "My hub" },
      { href: "/jobs", label: "Open roles" },
      { href: "/#mission", label: "Mission" },
      { href: "/#beliefs", label: "Beliefs" },
    ]);
    expect(signOut).toBe(false);
  });
});
