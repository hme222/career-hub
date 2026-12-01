import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Assessment } from "@/lib/discovery/check";

vi.mock("./package-action", () => ({ draftMyPackage: vi.fn() }));

import type { PackageState } from "./package-action";
import { DraftPackage, PackageStatus, withConfirm } from "./draft-package";

const a = { title: "Designer", company: "Acme", checkedOn: "2026-12-01" } as Assessment;
const render = (p: { exists: boolean; aiReady: boolean }) => renderToStaticMarkup(createElement(DraftPackage, { assessment: a, postingText: "text <b>", url: "https://x.com/jobs/12345", ...p }));

describe("Draft my package block", () => {
  it("offers the button when Claude is set up and no draft exists", () => {
    const html = render({ exists: false, aiReady: true });
    expect(html).toMatch(/<button[^>]*>Draft my package</);
    expect(html).not.toMatch(/<button[^>]*disabled[^>]*>Draft my package</);
    expect(html).not.toContain("Replace my earlier draft");
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
  });
  it("is disabled with one plain line when there is no API key", () => {
    const html = render({ exists: false, aiReady: false });
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Draft my package</);
    expect(html).toContain("Claude is off because no ANTHROPIC_API_KEY is set. Add it to .env.local and restart the server.");
  });
  it("becomes Replace my earlier draft, with a confirm step, when a draft exists", () => {
    const html = render({ exists: true, aiReady: true });
    expect(html).toContain("Replace my earlier draft");
    expect(html).not.toMatch(/>Draft my package<\/button>/);
  });
  it("says drafts only and sends the posting through a hidden field, escaped", () => {
    const html = render({ exists: false, aiReady: true });
    expect(html).toMatch(/Both stay on this Mac as drafts/);
    expect(html).toContain('name="postingText" value="text &lt;b&gt;"');
    expect(html).not.toMatch(/—/);
  });
  it("shows no success text before anything ran", () => {
    const html = render({ exists: false, aiReady: true });
    expect(html).not.toContain("Saved to Packets");
    expect(html).not.toContain("Resume built");
  });
});

describe("result message", () => {
  const html = (state: PackageState, pending = false) => renderToStaticMarkup(createElement(PackageStatus, { state, pending }));
  it("shows Saved to Packets, the cost, the resume location and the reminder after a save", () => {
    const h = html({ saved: { slug: "x", costLabel: "about $0.04", resume: { built: true, file: "A_B.docx", dir: "/Volumes/Out" } } });
    expect(h).toContain('href="/packets"');
    expect(h).toContain("Saved to Packets");
    expect(h).toContain("about $0.04");
    expect(h).toContain("Resume built: A_B.docx is in /Volumes/Out.");
    expect(h).not.toContain("Downloads");
    expect(h).toContain("Nothing was sent. Review the [YOURS] notes first.");
    expect(h).toContain('tabindex="-1"');
  });
  it("says the resume was not built, with the reason, but still shows the packet as saved", () => {
    const h = html({ saved: { slug: "x", costLabel: "about $0.04", resume: { built: false, reason: "Missing profile-facts.json." } } });
    expect(h).toContain("Saved to Packets");
    expect(h).toContain("The resume was not built: Missing profile-facts.json.");
    expect(h).not.toContain("Resume built");
  });
  it("shows an error without any Saved text", () => {
    const h = html({ error: "Claude returned no text. Nothing was saved. Try again." });
    expect(h).toContain("Claude returned no text. Nothing was saved. Try again.");
    expect(h).not.toContain("Saved to Packets");
    expect(h).not.toContain("Resume built");
  });
  it("shows only the working line while pending, and nothing at all before a run", () => {
    expect(html(null, true)).toContain("Drafting. This can take about a minute.");
    expect(html(null)).not.toContain("Saved");
  });
  it("sets confirm to yes on the form data it re-sends, and keeps the other fields", () => {
    const fd = new FormData();
    fd.set("postingText", "a\nb");
    const out = withConfirm(fd);
    expect(out.get("confirm")).toBe("yes");
    expect(out.get("postingText")).toBe("a\nb");
    expect(fd.get("confirm")).toBeNull();
  });
});
