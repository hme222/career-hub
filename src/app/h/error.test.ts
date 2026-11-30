import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import HubError from "./error";

describe("hosted error screen", () => {
  it("is a client component, as Next requires for error boundaries", () => {
    expect(readFileSync(path.join(__dirname, "error.tsx"), "utf8")).toMatch(/^["']use client["']/);
  });

  it("shows the plain copy and a retry button, and none of the error's details", () => {
    const err = Object.assign(new Error("secret detail: friend@example.test 42"), { digest: "digest-123" });
    const html = renderToStaticMarkup(createElement(HubError, { error: err, retry: () => {} }));
    expect(html).toContain("Something went wrong on our side. Your data is safe. Try again, or come back later.");
    expect(html).toMatch(/<button[^>]*type="button"[^>]*>Try again<\/button>/);
    expect(html).not.toMatch(/secret|friend@example|digest-123|\b42\b|stack/i);
  });
});
