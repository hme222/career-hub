import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * During `next build` (Cache Components on), reading cookies() is how a hosted
 * route tells Next to stop prerendering and wait for a real request. This stand-in
 * throws the way that bail-out does, so the test can see which happens first.
 */
const PRERENDER_STOP = "prerender stops here";
vi.mock("next/headers", () => ({
  cookies: async () => {
    throw new Error(PRERENDER_STOP);
  },
}));

const { supabaseServer } = await import("./auth");

afterEach(() => vi.unstubAllEnvs());

describe("supabaseServer during a local build", () => {
  it("reads cookies before checking Supabase settings, so a local build without them can still prerender around hosted routes", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "");
    await expect(supabaseServer()).rejects.toThrow(PRERENDER_STOP);
  });
});
