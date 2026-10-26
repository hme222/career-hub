import { afterEach, describe, expect, it, vi } from "vitest";
import { ReauthRequired, tokenRequest } from "./gmail";

afterEach(() => vi.unstubAllGlobals());

describe("tokenRequest", () => {
  it("throws ReauthRequired when Google answers invalid_grant", async () => {
    vi.stubGlobal("fetch", async () =>
      new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }),
    );
    await expect(tokenRequest({ grant_type: "refresh_token" })).rejects.toBeInstanceOf(ReauthRequired);
  });

  it("throws a plain error without echoing the response body for other failures", async () => {
    vi.stubGlobal("fetch", async () => new Response("secret-ish body", { status: 500 }));
    const err = await tokenRequest({ grant_type: "refresh_token" }).catch((e) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(ReauthRequired);
    expect(String(err.message)).not.toContain("secret-ish");
  });
});
