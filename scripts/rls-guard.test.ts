import { describe, expect, it } from "vitest";
import { checkRlsTarget } from "./rls-guard";

const URL = "https://devref.supabase.co";

describe("checkRlsTarget", () => {
  it("allows only when RLS_TEST_ALLOWED_HOST equals the Supabase URL's host", () => {
    expect(checkRlsTarget({ NEXT_PUBLIC_SUPABASE_URL: URL, RLS_TEST_ALLOWED_HOST: "devref.supabase.co" })).toEqual({ ok: true });
    expect(checkRlsTarget({ NEXT_PUBLIC_SUPABASE_URL: URL, RLS_TEST_ALLOWED_HOST: " DevRef.Supabase.co " })).toEqual({ ok: true });
  });

  it("refuses when RLS_TEST_ALLOWED_HOST is unset or empty", () => {
    for (const v of [undefined, "", "  "]) {
      const r = checkRlsTarget({ NEXT_PUBLIC_SUPABASE_URL: URL, RLS_TEST_ALLOWED_HOST: v });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/RLS_TEST_ALLOWED_HOST/);
    }
  });

  it("refuses a different host (for example production keys loaded) without printing either host", () => {
    const r = checkRlsTarget({ NEXT_PUBLIC_SUPABASE_URL: "https://prodref.supabase.co", RLS_TEST_ALLOWED_HOST: "devref.supabase.co" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).not.toMatch(/prodref|devref/);
      expect(r.message).toMatch(/production/);
    }
  });

  it("refuses a missing or invalid URL", () => {
    expect(checkRlsTarget({ RLS_TEST_ALLOWED_HOST: "devref.supabase.co" }).ok).toBe(false);
    expect(checkRlsTarget({ NEXT_PUBLIC_SUPABASE_URL: "not a url", RLS_TEST_ALLOWED_HOST: "devref.supabase.co" }).ok).toBe(false);
  });

  it("refuses a look-alike host that only contains the allowed one", () => {
    expect(checkRlsTarget({ NEXT_PUBLIC_SUPABASE_URL: "https://devref.supabase.co.evil.test", RLS_TEST_ALLOWED_HOST: "devref.supabase.co" }).ok).toBe(false);
  });

  it("is checked in the rls suite before any client is created", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new globalThis.URL("../supabase/tests/rls.test.ts", import.meta.url), "utf8");
    const guard = src.indexOf("checkRlsTarget(process.env)");
    expect(guard).toBeGreaterThan(0);
    expect(guard).toBeLessThan(src.indexOf("createClient(URL"));
    expect(src).toContain('RLS_TEST_CONFIRM !== "yes"');
  });
});
