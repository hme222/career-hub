import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The Claude call and the usage RPCs stay on the server. This walks every "use client" file under src/ and
 * everything it imports within src/ (directly or indirectly), and fails if any of it reaches the Anthropic SDK,
 * the model module (src/lib/ai/friend-model.ts), the cap module (src/lib/hosted/cap.ts) or the service-role
 * usage client (src/lib/hosted/usage-client.ts).
 *
 * The walk stops at a "use server" module: a client file that imports a Server Action gets only a reference
 * to it (the action runs on the server), so the action's own imports never reach the browser bundle.
 * `import type` is erased at build time, so it is skipped too.
 */

const SRC = path.resolve(__dirname, "../..");
const ROOT = path.resolve(SRC, "..");
const rel = (f: string) => path.relative(ROOT, f);

const FORBIDDEN_FILES = ["src/lib/ai/friend-model.ts", "src/lib/hosted/cap.ts", "src/lib/hosted/usage-client.ts"];
const FORBIDDEN_PACKAGE = /^@anthropic-ai\/sdk(\/|$)/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}

/** The file's leading directive ("use client" / "use server"), after any comments. */
function directive(code: string): string | undefined {
  const head = code.replace(/^(?:\s+|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, "");
  return /^["'](use client|use server)["']/.exec(head)?.[1];
}

function resolve(from: string, spec: string): string | undefined {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : undefined;
  if (!base) return undefined;
  for (const c of [`${base}.ts`, `${base}.tsx`, path.join(base, "index.ts"), path.join(base, "index.tsx")]) if (existsSync(c)) return c;
  return undefined;
}

/** Runtime import specifiers: type-only imports and exports are dropped first. */
function runtimeImports(code: string): string[] {
  const stripped = code
    .replace(/^\s*(import|export)\s+type\b[^;]*;?/gm, "")
    // import { type A, type B } from "x" is type-only as well.
    .replace(/^\s*import\s*\{\s*(?:type\s+\w+(?:\s+as\s+\w+)?\s*,?\s*)+\}\s*from\s*["'][^"']+["'];?/gm, "");
  return [...stripped.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']|require\(\s*["']([^"']+)["']\s*\)/g)].map((m) => m[1] ?? m[2]);
}

function violations(entries: string[]): string[] {
  const bad: string[] = [];
  for (const entry of entries) {
    const seen = new Set<string>();
    const queue = [{ file: entry, via: rel(entry) }];
    while (queue.length) {
      const { file, via } = queue.pop()!;
      if (seen.has(file)) continue;
      seen.add(file);
      if (FORBIDDEN_FILES.includes(rel(file))) {
        bad.push(via);
        continue;
      }
      const code = readFileSync(file, "utf8");
      if (file !== entry && directive(code) === "use server") continue;
      for (const spec of runtimeImports(code)) {
        if (FORBIDDEN_PACKAGE.test(spec)) bad.push(`${via} -> ${spec}`);
        const next = resolve(file, spec);
        if (next) queue.push({ file: next, via: `${via} -> ${rel(next)}` });
      }
    }
  }
  return bad;
}

const all = walk(SRC);
const clientFiles = all.filter((f) => directive(readFileSync(f, "utf8")) === "use client");

describe("client components never reach the Claude call or the usage RPCs", () => {
  it("finds the client components, hosted and owner", () => {
    const names = clientFiles.map(rel);
    expect(names).toContain("src/app/h/jobs/[id]/notes-form.tsx");
    expect(names).toContain("src/app/h/jobs/[id]/drafts-ui.tsx");
    expect(names.length).toBeGreaterThan(15);
  });

  it("the forbidden files exist, so the check is live", () => {
    for (const f of FORBIDDEN_FILES) expect(existsSync(path.join(ROOT, f)), f).toBe(true);
    expect(runtimeImports(readFileSync(path.join(ROOT, "src/lib/ai/friend-model.ts"), "utf8"))).toContain("@anthropic-ai/sdk");
  });

  it("the walk does reach the model through a server module when the boundary is ignored", () => {
    // Proves the "use server" stop is what keeps clients clean: the notes action itself reaches friend-model.ts.
    const action = path.join(SRC, "app/h/jobs/notes-actions.ts");
    expect(directive(readFileSync(action, "utf8"))).toBe("use server");
    // Transitive: notes-actions.ts, then src/lib/ai/summarize-notes.ts, then src/lib/ai/friend-model.ts.
    const found = violations([action]);
    expect(found.some((v) => v.endsWith("src/lib/ai/summarize-notes.ts -> src/lib/ai/friend-model.ts"))).toBe(true);
  });

  it("no client file, nor anything it imports within src/, imports the SDK, friend-model, cap or usage-client", () => {
    expect(violations(clientFiles)).toEqual([]);
  });
});
