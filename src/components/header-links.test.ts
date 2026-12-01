import { describe, expect, it } from "vitest";
import { headerLinks, ownerLinks, showHostedControls } from "./header-links";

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

  it("public header leads with Open roles, has no owner-only link and no sign-out", () => {
    const { links, signOut } = headerLinks(false);
    expect(links[0]).toEqual({ href: "/jobs", label: "Open roles" });
    expect(links.map((l) => l.href)).not.toContain("/dashboard");
    expect(links.map((l) => l.href)).not.toContain("/profile");
    expect(signOut).toBe(false);
  });

  it("Mission and Beliefs links appear only once their copy is real", () => {
    expect(ownerLinks({ mission: false, beliefs: false }).map((l) => l.label)).toEqual(["Open roles"]);
    expect(ownerLinks({ mission: true, beliefs: true }).map((l) => l.label)).toEqual(["Open roles", "Mission", "Beliefs"]);
  });
});
