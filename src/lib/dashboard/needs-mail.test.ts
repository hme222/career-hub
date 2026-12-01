import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/security/token-store", () => ({
  loadRefreshToken: vi.fn(async () => "refresh"),
  saveRefreshToken: vi.fn(async () => {}),
}));

const gmail = await import("./gmail");

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const meta = (id: string, subject: string) =>
  json({ id, internalDate: String(Date.parse("2026-11-20T10:00:00Z")), snippet: "", payload: { headers: [{ name: "Subject", value: subject }, { name: "From", value: "Ana <ana@acme.com>" }] } });

beforeEach(() => gmail.forgetAccessToken());
afterEach(() => vi.unstubAllGlobals());

describe("interview and offer emails are searched on their own", () => {
  it("reads every page, so a busy inbox cannot push one out", async () => {
    const lists: URL[] = [];
    vi.stubGlobal("fetch", vi.fn(async (input: unknown) => {
      const u = String(input);
      if (u.includes("oauth2")) return json({ access_token: "tok", expires_in: 3600 });
      if (u.includes("/messages?")) {
        const url = new URL(u);
        lists.push(url);
        return url.searchParams.get("pageToken")
          ? json({ messages: [{ id: "old", threadId: "t2" }] })
          : json({ messages: [{ id: "new", threadId: "t1" }], nextPageToken: "p2" });
      }
      return u.includes("/messages/old") ? meta("old", "Interview availability") : meta("new", "Next steps: schedule a call");
    }));
    const mail = await gmail.getNeedsMail();
    expect(mail.map((m) => m.id)).toEqual(["new", "old"]);
    expect(mail.every((m) => m.status === "interview")).toBe(true);
    expect(lists).toHaveLength(2);
    expect(lists[0].searchParams.get("q")).toMatch(/interview/);
    expect(lists[0].searchParams.get("q")).toMatch(/-in:trash/);
    expect(lists[0].searchParams.get("q")).toMatch(/-from:me/); // your own outreach is not waiting on you
  });

  it("merges with the newest job mail without showing an email twice", () => {
    const a = { id: "a" } as never;
    const b = { id: "b" } as never;
    expect(gmail.mergeMail([a], [b, a]).map((m: { id: string }) => m.id)).toEqual(["a", "b"]);
  });
});
