import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Secrets never get a NEXT_PUBLIC_ name. Next inlines every NEXT_PUBLIC_ variable into the browser bundle, so
 * the Anthropic key or the Supabase service-role key under such a name would ship to every visitor. This scans
 * every source and config file in the repo (not docs) for such a name, and checks that next.config does not
 * expose either secret through its `env` block.
 *
 * The forbidden names are built from parts so this file does not match itself.
 */

const ROOT = path.resolve(__dirname, "../../..");
const SKIP_DIRS = new Set(["node_modules", ".next", ".git", ".data", ".vercel", "application-docs", "data", "public", "coverage", "dist", ".superpowers", ".claude"]);
const SOURCE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts|json)$/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    if (SKIP_DIRS.has(n)) return [];
    const p = path.join(dir, n);
    const s = statSync(p);
    return s.isDirectory() ? walk(p) : SOURCE.test(n) && n !== "package-lock.json" ? [p] : [];
  });
}

const PUB = "NEXT_" + "PUBLIC_";
const FORBIDDEN: [string, RegExp][] = [
  ["a public Anthropic name", new RegExp(`${PUB}[A-Z0-9_]*ANTHROPIC`)],
  ["a public service-role name", new RegExp(`${PUB}[A-Z0-9_]*SERVICE_?ROLE`)],
  ["a public Supabase secret name", new RegExp(`${PUB}SUPABASE_[A-Z0-9_]*(SECRET|SERVICE)`)],
];

const files = walk(ROOT);
const rel = (f: string) => path.relative(ROOT, f);

describe("secrets never get a public (NEXT_PUBLIC_) name", () => {
  it("scans the app, scripts, MCP server, Supabase tests and root config", () => {
    const names = files.map(rel);
    for (const f of ["src/proxy.ts", "src/lib/ai/friend-model.ts", "src/lib/hosted/usage-client.ts", "scripts/hosted-admin.ts", "mcp/server.ts", "supabase/tests/rls.test.ts", "next.config.ts", "package.json"]) {
      expect(names).toContain(f);
    }
  });

  it("the patterns match what they should and not the real public names", () => {
    const hit = (s: string) => FORBIDDEN.some(([, re]) => re.test(s));
    expect(hit(`${PUB}ANTHROPIC_API_KEY`)).toBe(true);
    expect(hit(`${PUB}SUPABASE_SERVICE_ROLE_KEY`)).toBe(true);
    expect(hit(`${PUB}SUPABASE_SECRET_KEY`)).toBe(true);
    expect(hit(`${PUB}SUPABASE_URL`)).toBe(false);
    expect(hit(`${PUB}SUPABASE_ANON_KEY`)).toBe(false);
    expect(hit(`${PUB}SITE_URL`)).toBe(false);
  });

  it("no source or config file references a public name for the Anthropic key or the service-role key", () => {
    const bad = files.flatMap((f) => {
      const code = readFileSync(f, "utf8");
      return FORBIDDEN.filter(([, re]) => re.test(code)).map(([what]) => `${rel(f)}: ${what}`);
    });
    expect(bad).toEqual([]);
  });

  it("next.config does not pass either secret to the browser through its env block", () => {
    const config = readFileSync(path.join(ROOT, "next.config.ts"), "utf8");
    expect(config).not.toMatch(/ANTHROPIC_API_KEY|SUPABASE_SERVICE_ROLE_KEY/);
  });
});
