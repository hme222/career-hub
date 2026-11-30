import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The hosted deployment must never receive personal data, secrets or local tooling. .vercelignore keeps them
 * out of a Vercel upload; this fails if the file is missing or loses any of these entries.
 */

const ROOT = path.resolve(__dirname, "../../..");
const REQUIRED = [
  ".data/",
  "data/",
  "application-docs/",
  "mount-sinai-ai-audit-and-senior-review.md",
  ".env*",
  ".mcp.json",
  ".superpowers/",
  ".claude/",
  "*.pem",
];

describe(".vercelignore", () => {
  it("exists at the repo root", () => {
    expect(existsSync(path.join(ROOT, ".vercelignore"))).toBe(true);
  });

  it("excludes every personal-data, secret and local-tooling path", () => {
    const lines = readFileSync(path.join(ROOT, ".vercelignore"), "utf8")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"))
      .map((l) => l.replace(/^\//, ""));
    for (const entry of REQUIRED) expect(lines, entry).toContain(entry);
    // No negation line may re-include anything.
    expect(lines.filter((l) => l.startsWith("!"))).toEqual([]);
  });
});
