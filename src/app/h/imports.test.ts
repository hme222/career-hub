import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The hosted pages must not reach owner-only code, even through another import. This walks every
 * import (direct and indirect) of every file under src/app/h/ and fails on the first path that
 * touches the owner dashboard, the page reader, packets or programs, and fails if the hosted code itself
 * uses local files or SQLite.
 */

const SRC = path.resolve(__dirname, "../..");
const FORBIDDEN = [
  /^src\/lib\/dashboard\//,
  /^src\/app\/dashboard\//,
  /^src\/lib\/discovery\/page-reader\./,
  /^src\/lib\/packets\//,
  /^src\/lib\/programs\//,
];
const FORBIDDEN_MODULES = ["node:sqlite", "node:fs", "node:fs/promises", "fs"];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

function resolve(from: string, spec: string): string | undefined {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : undefined;
  if (!base) return undefined;
  for (const c of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) if (existsSync(c)) return c;
  return undefined;
}

const rel = (f: string) => path.relative(path.resolve(SRC, ".."), f);
const IMPORT = /(?:from|import)\s*\(?\s*["']([^"']+)["']/g;

function violations(entries: string[]): string[] {
  const seen = new Set<string>();
  const bad: string[] = [];
  const queue = entries.map((e) => ({ file: e, via: rel(e) }));
  while (queue.length) {
    const { file, via } = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (FORBIDDEN.some((re) => re.test(rel(file)))) bad.push(`${via} -> ${rel(file)}`);
    // `import type` is erased at build time, so it cannot pull code in.
    const code = readFileSync(file, "utf8").replace(/^\s*(import|export)\s+type\b[^;]*;?/gm, "");
    for (const m of code.matchAll(IMPORT)) {
      // Local-file modules are forbidden anywhere the hosted code reaches, including the Supabase stores.
      if (FORBIDDEN_MODULES.includes(m[1])) bad.push(`${via} -> ${m[1]}`);
      const next = resolve(file, m[1]);
      if (next) queue.push({ file: next, via: `${via} -> ${rel(next)}` });
    }
  }
  return bad;
}

describe("hosted pages import boundary", () => {
  const entries = [...walk(path.join(SRC, "app/h")), ...walk(path.join(SRC, "lib/hosted")), path.join(SRC, "lib/stores/supabase.ts")].filter((f) => !/\.test\.tsx?$/.test(f));

  it("finds the hosted files", () => {
    expect(entries.length).toBeGreaterThan(10);
  });

  it("covers the Supabase stores, which must not reach node:fs or node:sqlite", () => {
    expect(entries.map(rel)).toContain("src/lib/stores/supabase.ts");
  });

  it("no hosted page or action reaches owner-only code, directly or indirectly", () => {
    expect(violations(entries)).toEqual([]);
  });
});
