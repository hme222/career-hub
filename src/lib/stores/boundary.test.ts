import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Guard for the storage boundary. Only src/lib/stores/ may talk to the database tables, and only
 * the cap module, usage-client.ts, the owner-only admin module (src/lib/admin/) and the owner-run scripts may touch the service-role key or the usage functions.
 * It scans every source file git knows about (tracked, or new and not ignored), in every
 * directory including mcp/ and the root config files. A new file that needs an exception must be
 * added to an allow-list below, with a reason.
 */

const ROOT = path.resolve(__dirname, "../../..");
const SELF = "src/lib/stores/boundary.test.ts";
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|mts|cts)$/;
const SKIPPED = /^(node_modules|\.next|\.git|\.superpowers|docs|application-docs|supabase\/tests)\//;

function listFiles(): string[] {
  const out = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard", "-z"], { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return out.split("\0").filter((f) => f && CODE.test(f) && !SKIPPED.test(f) && !f.includes("node_modules/") && f !== SELF);
}

const files = listFiles();
const read = (f: string) => readFileSync(path.join(ROOT, f), "utf8");
const inStores = (f: string) => f.startsWith("src/lib/stores/");

/** Files outside src/lib/stores/ that may import any @supabase/* package, and why. */
const SUPABASE_IMPORT_ALLOWED: Record<string, string> = {
  "src/lib/hosted/auth.ts": "builds the cookie-based user session client (supabaseServer) for sign-in and route handlers",
  "src/proxy.ts": "refreshes the session cookie and gates /h/* using @supabase/ssr",
  "scripts/hosted-admin.ts": "owner-run admin CLI that manages invites with the service-role client",
  "src/lib/hosted/usage-client.ts": "the one server-only module that builds the service-role client, for the two AI usage calls and nothing else",
  "scripts/seed-hosted-demo.ts": "owner-run dev seed that creates one throwaway test user and rows with the admin client",
  "src/lib/admin/client.ts": "builds the service-role client for the local owner hub's Friends page (/admin), owner session checked first; hosted code cannot import src/lib/admin/",
};

/** Files outside src/lib/stores/ that may use .from() on database tables, and why. */
const TABLE_ALLOWED: Record<string, string> = {
  "scripts/hosted-admin.ts": "owner-run admin CLI reads and writes invites and audit_log, and reads ai_usage and ai_usage_retired, with the service-role client",
  "scripts/seed-hosted-demo.ts": "owner-run dev seed inserts a test invite, profile and four pipeline rows (with backdated updated_at, which the stores cannot do)",
  "src/lib/admin/friends.ts": "local owner hub's Friends page reads invites, ai_usage and ai_usage_retired and adds or removes invites, like the admin CLI",
};

/** Files outside src/lib/stores/ that may reference the service-role key name or the usage functions, and why. */
const SERVICE_ROLE_ALLOWED: Record<string, string> = {
  "src/lib/hosted/cap.ts": "the spend cap calls reserve_ai_usage and settle_ai_usage with the service-role client",
  "src/lib/hosted/cap.test.ts": "tests for the spend cap",
  "src/lib/admin/supabase-admin.ts": "shared by the admin CLI and the owner hub's Friends page; reads the service-role key name from the environment (readEnv)",
  "src/lib/admin/friends.test.ts": "tests for the Friends page data, which name the key variable",
  "src/app/admin/actions.test.ts": "tests for the Friends page Server Actions, which set and clear the key variable",
  "scripts/hosted-admin.test.ts": "tests for the admin CLI, which names the key variable",
  "src/lib/hosted/usage-client.ts": "the one server-only module that reads the service-role key and builds the client handed to the spend cap",
  "scripts/seed-hosted-demo.ts": "owner-run dev seed reads the service-role key from the environment",
  "scripts/seed-hosted-demo.test.ts": "tests for the seed guard, which names the key variable",
  "src/lib/security/public-env.test.ts": "guard test that fails if the service-role key ever gets a NEXT_PUBLIC_ name; names the key to forbid it",
};

/** Friend tables (job_notes, follow_up_drafts, cover_letters and mock_interviews included) are only reached through the stores. */
const SUPABASE_IMPORT = /["'`]@supabase\/[^"'`]+["'`]/;
const TABLES = "pipeline_items|profiles|chats|job_notes|follow_up_drafts|cover_letters|voice_samples|voice_settings|mock_interviews|ai_usage_retired|ai_usage|invites|audit_log";
const FRIEND_TABLE = new RegExp(`\\.from\\(\\s*["'\`](${TABLES})["'\`]`);
const SERVICE_ROLE = /SUPABASE_SERVICE_ROLE_KEY|SERVICE_ROLE|\b(reserve_ai_usage|settle_ai_usage)\b/;

describe("storage boundary", () => {
  it("scans every kind of source file, including mcp/ and root config", () => {
    expect(files.length).toBeGreaterThan(50);
    for (const f of ["src/lib/stores/supabase.ts", "mcp/server.ts", "mcp/tools.ts", "next.config.ts", "eslint.config.mjs", "scripts/hosted-admin.ts"]) {
      expect(files, `${f} should be scanned`).toContain(f);
    }
    expect(files.some((f) => f.startsWith("supabase/tests/"))).toBe(false);
  });

  it("only allow-listed files outside src/lib/stores/ import any @supabase/* package", () => {
    const offenders = files.filter((f) => !inStores(f) && !(f in SUPABASE_IMPORT_ALLOWED) && SUPABASE_IMPORT.test(read(f)));
    expect(offenders, `import Supabase only inside src/lib/stores/ (or add a reasoned exception): ${offenders.join(", ")}`).toEqual([]);
  });

  it("no file outside src/lib/stores/ reads or writes database tables with .from() unless allow-listed", () => {
    const offenders = files.filter((f) => !inStores(f) && !(f in TABLE_ALLOWED) && FRIEND_TABLE.test(read(f)));
    expect(offenders, `use the stores from src/lib/stores/ instead: ${offenders.join(", ")}`).toEqual([]);
  });

  it("only allow-listed files mention the service-role key or the AI usage functions, including src/lib/stores/", () => {
    const offenders = files.filter((f) => !(f in SERVICE_ROLE_ALLOWED) && SERVICE_ROLE.test(read(f)));
    expect(offenders, `service-role access belongs in src/lib/hosted/usage-client.ts, src/lib/hosted/cap.ts or the owner-run scripts: ${offenders.join(", ")}`).toEqual([]);
  });

  it("only the chat, notes, draft, cover letter, interview and negotiation actions import the usage client, and no client component does", () => {
    const importers = files.filter((f) => /["'`][^"'`]*\/usage-client["'`]/.test(read(f))).sort();
    expect(importers).toEqual([
      "src/app/h/chat/actions.test.ts",
      "src/app/h/chat/actions.ts",
      "src/app/h/jobs/cover-letter-actions.test.ts",
      "src/app/h/jobs/cover-letter-actions.ts",
      "src/app/h/jobs/draft-actions.test.ts",
      "src/app/h/jobs/draft-actions.ts",
      "src/app/h/jobs/interview-actions.test.ts",
      "src/app/h/jobs/interview-actions.ts",
      "src/app/h/jobs/negotiation-actions.test.ts",
      "src/app/h/jobs/negotiation-actions.ts",
      "src/app/h/jobs/notes-actions.test.ts",
      "src/app/h/jobs/notes-actions.ts",
    ]);
    expect(read("src/lib/hosted/usage-client.ts")).not.toMatch(/^["']use client["']/m);
  });

  it("every allow-list entry still exists and still needs its exception", () => {
    const lists: [string, Record<string, string>, RegExp][] = [
      ["SUPABASE_IMPORT_ALLOWED", SUPABASE_IMPORT_ALLOWED, SUPABASE_IMPORT],
      ["TABLE_ALLOWED", TABLE_ALLOWED, FRIEND_TABLE],
      ["SERVICE_ROLE_ALLOWED", SERVICE_ROLE_ALLOWED, SERVICE_ROLE],
    ];
    for (const [name, list, re] of lists) {
      for (const [f, reason] of Object.entries(list)) {
        expect(reason.length, `${f} needs a reason`).toBeGreaterThan(10);
        expect(files, `${f} is in ${name} but missing`).toContain(f);
        expect(re.test(read(f)), `${f} no longer needs its ${name} exception: remove it`).toBe(true);
      }
    }
  });
});

describe("boundary matchers", () => {
  it("SUPABASE_IMPORT catches any @supabase package, deep imports and dynamic imports", () => {
    for (const s of [
      'import { createClient } from "@supabase/supabase-js";',
      "import { createServerClient } from '@supabase/ssr'",
      'import x from "@supabase/auth-helpers-nextjs"',
      'import { y } from "@supabase/supabase-js/dist/module/lib/types"',
      "const { createClient } = await import('@supabase/supabase-js')",
      'const m = require("@supabase/ssr")',
      "import(`@supabase/postgrest-js`)",
    ]) expect(SUPABASE_IMPORT.test(s), s).toBe(true);
    for (const s of ['import { z } from "zod";', "// supabase is great", 'const x = "supabase-js"', 'import a from "@types/node"']) {
      expect(SUPABASE_IMPORT.test(s), s).toBe(false);
    }
  });

  it("FRIEND_TABLE catches every table, any quote style and a line break, and ignores unrelated .from()", () => {
    for (const t of TABLES.split("|")) {
      expect(FRIEND_TABLE.test(`supabase.from("${t}").select()`), t).toBe(true);
      expect(FRIEND_TABLE.test(`db.from('${t}')`), t).toBe(true);
      expect(FRIEND_TABLE.test(`db.from(\`${t}\`)`), t).toBe(true);
    }
    expect(FRIEND_TABLE.test('client\n  .from(\n    "ai_usage"\n  )')).toBe(true);
    for (const s of ["Array.from({ length: 3 })", 'db.from("other_table")', "x.from(profilesList)", 'db.from("profiles_extra")']) {
      expect(FRIEND_TABLE.test(s), s).toBe(false);
    }
  });

  it("SERVICE_ROLE catches the key name, role mentions and both usage functions", () => {
    for (const s of ["process.env.SUPABASE_SERVICE_ROLE_KEY", 'client.rpc("reserve_ai_usage", {})', "rpc('settle_ai_usage')", "const SERVICE_ROLE = 1"]) {
      expect(SERVICE_ROLE.test(s), s).toBe(true);
    }
    for (const s of ["process.env.NEXT_PUBLIC_SUPABASE_URL", "reserve_ai_usage_extra", "const role = 'authenticated'"]) {
      expect(SERVICE_ROLE.test(s), s).toBe(false);
    }
  });

  it("the file filter accepts every script extension and rejects docs and non-code", () => {
    for (const f of ["a.ts", "a.tsx", "a.js", "a.jsx", "a.mjs", "a.cjs", "a.mts", "a.cts"]) expect(CODE.test(f), f).toBe(true);
    for (const f of ["a.md", "a.json", "a.sql", "a.css"]) expect(CODE.test(f), f).toBe(false);
    for (const f of ["docs/x.ts", "supabase/tests/rls.test.ts", ".superpowers/x.ts", "node_modules/x.js"]) expect(SKIPPED.test(f), f).toBe(true);
    for (const f of ["mcp/server.ts", "src/proxy.ts", "next.config.ts", "supabase/migrations/x.ts"]) expect(SKIPPED.test(f), f).toBe(false);
  });
});
