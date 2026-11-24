import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard for the storage boundary. Only src/lib/stores/ may talk to the friend tables, and only
 * the cap module and the admin script may touch the service-role key or the usage functions.
 * A new file that needs an exception must be added to an allow-list below, with a reason.
 */

const ROOT = path.resolve(__dirname, "../../..");
const SELF = "src/lib/stores/boundary.test.ts";

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) {
      if (e.name !== "node_modules" && e.name !== ".next") walk(rel, out);
    } else if (/\.(ts|tsx|mts|js|jsx|mjs)$/.test(e.name)) out.push(rel);
  }
  return out;
}

const files = [...walk("src"), ...walk("scripts")].filter((f) => f !== SELF);
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const inStores = (f: string) => f.startsWith("src/lib/stores/");

/** Files outside src/lib/stores/ that may import the Supabase client libraries, and why. */
const SUPABASE_IMPORT_ALLOWED: Record<string, string> = {
  "src/lib/hosted/auth.ts": "builds the cookie-based user session client (supabaseServer) for sign-in and route handlers",
  "src/proxy.ts": "refreshes the session cookie and gates /h/* using @supabase/ssr",
  "scripts/hosted-admin.ts": "owner-run admin CLI that manages invites with the service-role client",
};

/** Files outside src/lib/stores/ that may reference the service-role key name or the usage functions, and why. */
const SERVICE_ROLE_ALLOWED: Record<string, string> = {
  "src/lib/hosted/cap.ts": "the spend cap calls reserve_ai_usage and settle_ai_usage with the service-role client",
  "src/lib/hosted/cap.test.ts": "tests for the spend cap",
  "scripts/hosted-admin.ts": "owner-run admin CLI reads the service-role key from the environment",
  "scripts/hosted-admin.test.ts": "tests for the admin CLI, which names the key variable",
};

const SUPABASE_IMPORT = /["']@supabase\/(supabase-js|ssr)["']/;
const FRIEND_TABLE = /\.from\(\s*["'`](pipeline_items|profiles|chats|job_notes|follow_up_drafts)["'`]/;
const SERVICE_ROLE = /SUPABASE_SERVICE_ROLE_KEY|SERVICE_ROLE|\b(reserve_ai_usage|settle_ai_usage)\b/;

describe("storage boundary", () => {
  it("scans a believable number of files", () => {
    expect(files.length).toBeGreaterThan(50);
    expect(files).toContain("src/lib/stores/supabase.ts");
  });

  it("only allow-listed files outside src/lib/stores/ import @supabase/supabase-js or @supabase/ssr", () => {
    const offenders = files.filter((f) => !inStores(f) && !(f in SUPABASE_IMPORT_ALLOWED) && SUPABASE_IMPORT.test(read(f)));
    expect(offenders, `import the Supabase client only inside src/lib/stores/ (or add a reasoned exception): ${offenders.join(", ")}`).toEqual([]);
  });

  it("no file outside src/lib/stores/ reads or writes the friend tables with .from()", () => {
    const offenders = files.filter((f) => !inStores(f) && FRIEND_TABLE.test(read(f)));
    expect(offenders, `use the stores from src/lib/stores/ instead: ${offenders.join(", ")}`).toEqual([]);
  });

  it("only allow-listed files mention the service-role key or the AI usage functions, including src/lib/stores/", () => {
    const offenders = files.filter((f) => !(f in SERVICE_ROLE_ALLOWED) && SERVICE_ROLE.test(read(f)));
    expect(offenders, `service-role access belongs in src/lib/hosted/cap.ts or scripts/hosted-admin.ts: ${offenders.join(", ")}`).toEqual([]);
  });

  it("every allow-list entry still exists and still needs its exception", () => {
    for (const f of Object.keys(SUPABASE_IMPORT_ALLOWED)) {
      expect(files, `${f} is allow-listed but missing`).toContain(f);
      expect(SUPABASE_IMPORT.test(read(f)), `${f} no longer imports Supabase: remove it from SUPABASE_IMPORT_ALLOWED`).toBe(true);
    }
    for (const f of Object.keys(SERVICE_ROLE_ALLOWED)) {
      expect(files, `${f} is allow-listed but missing`).toContain(f);
      expect(SERVICE_ROLE.test(read(f)), `${f} no longer needs service-role access: remove it from SERVICE_ROLE_ALLOWED`).toBe(true);
    }
  });

  it("the matchers catch what they should", () => {
    expect(SUPABASE_IMPORT.test('import { createClient } from "@supabase/supabase-js";')).toBe(true);
    expect(SUPABASE_IMPORT.test("const { createClient } = await import('@supabase/ssr')")).toBe(true);
    expect(FRIEND_TABLE.test('supabase.from("pipeline_items").select()')).toBe(true);
    expect(FRIEND_TABLE.test("db.from(`chats`)")).toBe(true);
    expect(FRIEND_TABLE.test('Array.from({ length: 3 })')).toBe(false);
    expect(SERVICE_ROLE.test('client.rpc("reserve_ai_usage", {})')).toBe(true);
    expect(SERVICE_ROLE.test("process.env.SUPABASE_SERVICE_ROLE_KEY")).toBe(true);
  });
});
