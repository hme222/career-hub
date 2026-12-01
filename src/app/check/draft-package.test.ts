import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Assessment } from "@/lib/discovery/check";

vi.mock("./package-action", () => ({ draftMyPackage: vi.fn() }));

import { DraftPackage } from "./draft-package";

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
