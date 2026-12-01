import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ owner: vi.fn(), ai: vi.fn(), profile: vi.fn(), draft: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/dashboard/session", () => ({ isOwnerSignedIn: m.owner }));
vi.mock("@/lib/ai/ask-claude", () => ({ aiConfigured: m.ai }));
vi.mock("@/lib/profile/store", () => ({ readProfile: m.profile }));
vi.mock("@/lib/package/draft-package", () => ({ draftPackage: m.draft }));

import { draftMyPackage } from "./package-action";

const assessment = {
  checkedOn: "2026-12-01", title: "Designer", company: "Acme", verdict: "Apply now", headline: "h",
  reply: { score: 4, meaning: "m", reasons: [], raise: [] }, fit: { score: 4, meaning: "m", reasons: [] },
  knockouts: [], matched: [], gaps: [], listing: { verdict: "apply", signals: [] }, alreadyTracked: false, notTargetRole: false, nextSteps: [],
};
const form = (o: Record<string, string> = {}) => {
  const fd = new FormData();
  const all = { assessment: JSON.stringify(assessment), postingText: "Posting text\r\nline two", url: "https://x.com/jobs/12345", ...o };
  for (const [k, v] of Object.entries(all)) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  m.owner.mockReset().mockResolvedValue(true);
  m.ai.mockReset().mockReturnValue(true);
  m.profile.mockReset().mockResolvedValue({ identity: { firstName: "H" } });
  m.draft.mockReset().mockResolvedValue({ ok: true, slug: "acme-designer-12345", costLabel: "about $0.04", resume: { built: true, file: "f.docx", dir: "/out" } });
});

describe("draftMyPackage", () => {
  it("throws for anyone who is not the signed-in owner, before doing anything", async () => {
    m.owner.mockResolvedValue(false);
    await expect(draftMyPackage(null, form())).rejects.toThrow("Not authorized.");
    expect(m.draft).not.toHaveBeenCalled();
    expect(m.profile).not.toHaveBeenCalled();
  });
  it("says Claude is off when there is no key, and calls nothing", async () => {
    m.ai.mockReturnValue(false);
    expect(await draftMyPackage(null, form())).toEqual({ error: "Claude is off because no ANTHROPIC_API_KEY is set. Add it to .env.local and restart the server." });
    expect(m.draft).not.toHaveBeenCalled();
  });
  it("returns saved with the cost and resume outcome", async () => {
    expect(await draftMyPackage(null, form())).toEqual({ saved: { slug: "acme-designer-12345", costLabel: "about $0.04", resume: { built: true, file: "f.docx", dir: "/out" } } });
  });
  it("passes the posting text untouched and the confirm flag only when it is exactly yes", async () => {
    await draftMyPackage(null, form());
    expect(m.draft.mock.calls[0][0]).toMatchObject({ postingText: "Posting text\r\nline two", url: "https://x.com/jobs/12345", confirmReplace: false });
    await draftMyPackage(null, form({ confirm: "yes" }));
    expect(m.draft.mock.calls[1][0].confirmReplace).toBe(true);
    await draftMyPackage(null, form({ confirm: "true" }));
    expect(m.draft.mock.calls[2][0].confirmReplace).toBe(false);
  });
  it("returns the plain error from the drafter and never a saved state", async () => {
    m.draft.mockResolvedValue({ ok: false, message: "Claude returned no text. Nothing was saved. Try again." });
    expect(await draftMyPackage(null, form())).toEqual({ error: "Claude returned no text. Nothing was saved. Try again." });
  });
  it("returns the confirm message when a draft exists and was not confirmed", async () => {
    m.draft.mockResolvedValue({ ok: false, needsConfirm: true, message: "A packet for this job is already saved. Replace it to draft again." });
    const r = await draftMyPackage(null, form());
    expect(r).toEqual({ error: "A packet for this job is already saved. Replace it to draft again." });
  });
  it("refuses a garbled assessment, an empty posting, or an insecure link, without calling Claude", async () => {
    for (const bad of [form({ assessment: "nope" }), form({ postingText: "  " }), form({ url: "http://x.com/jobs/12345" })]) {
      const r = await draftMyPackage(null, bad);
      expect(r?.error).toBeTruthy();
      expect(r?.saved).toBeUndefined();
    }
    expect(m.draft).not.toHaveBeenCalled();
  });
  it("says so when the profile cannot be read", async () => {
    m.profile.mockRejectedValue(new Error("missing"));
    const r = await draftMyPackage(null, form());
    expect(r?.error).toMatch(/profile/);
    expect(m.draft).not.toHaveBeenCalled();
  });
});
