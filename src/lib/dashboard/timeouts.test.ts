import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeadlineExceeded, withDeadline } from "./deadline";

vi.mock("@/lib/security/token-store", () => ({
  loadRefreshToken: vi.fn(async () => "refresh"),
  saveRefreshToken: vi.fn(async () => {}),
}));
vi.mock("@/lib/discovery/board", () => ({ getBoardListings: vi.fn(async () => ({ listings: [], suspicious: 0 })) }));
vi.mock("@/lib/discovery/companies", () => ({ getCompanyListings: vi.fn(async () => ({ listings: [], suspicious: 0 })) }));

const gmail = await import("./gmail");
const { getAdmissions } = await import("./admissions");
const { getNeedsAnswer } = await import("./answered");

/** A request that never answers on its own: it only ends when its time limit aborts it, like a stalled socket. */
const hang = (_url: unknown, init?: RequestInit) =>
  new Promise<Response>((_, reject) => {
    init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
  });

/** What fetch throws when AbortSignal.timeout fires, without waiting the real 10 seconds. */
const timedOut = (): Promise<Response> => Promise.reject(new DOMException("The operation was aborted due to timeout", "TimeoutError"));

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const token = () => json({ access_token: "tok", expires_in: 3600 });
const url = (input: unknown) => String(input);

beforeEach(() => gmail.forgetAccessToken());
afterEach(() => vi.unstubAllGlobals());

describe("withDeadline", () => {
  it("passes through work that finishes in time", async () => {
    await expect(withDeadline(Promise.resolve(7), 1000)).resolves.toBe(7);
  });
  it("gives up on work that hangs, with a readable message", async () => {
    const err = (await withDeadline(new Promise(() => {}), 20).catch((e: Error) => e)) as Error;
    expect(err).toBeInstanceOf(DeadlineExceeded);
    expect(err.message).toMatch(/longer than 0 seconds|Reload/);
  });
});

describe("Gmail requests have a time limit", () => {
  it("cuts off a hung request and says so", async () => {
    vi.stubGlobal("fetch", vi.fn(hang));
    const start = Date.now();
    const err = (await gmail.gmailJson("https://gmail.googleapis.com/x", "tok", "Gmail list", 30).catch((e: Error) => e)) as Error;
    expect(Date.now() - start).toBeLessThan(2000);
    expect(err.message).toBe("Gmail list did not answer within 0 seconds");
  });
  it("sends a time limit with every request", async () => {
    const f = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", f);
    await gmail.gmailJson("https://gmail.googleapis.com/x", "tok");
    expect(f).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ signal: expect.any(AbortSignal) }));
  });
  it("the token request has a time limit too", async () => {
    vi.stubGlobal("fetch", vi.fn(timedOut));
    await expect(gmail.tokenRequest({ grant_type: "refresh_token" })).rejects.toThrow(/did not answer within 10 seconds/);
  });
});

describe("one access token per page load", () => {
  it("asks Google once when every loader wants a token at the same time", async () => {
    const f = vi.fn(async () => token());
    vi.stubGlobal("fetch", f);
    const tokens = await Promise.all([gmail.accessToken(), gmail.accessToken(), gmail.accessToken()]);
    expect(tokens).toEqual(["tok", "tok", "tok"]);
    expect(await gmail.accessToken()).toBe("tok");
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("asks again after a failed request instead of keeping the failure", async () => {
    const f = vi.fn(timedOut).mockImplementationOnce(timedOut).mockImplementation(async () => token());
    vi.stubGlobal("fetch", f);
    await expect(gmail.accessToken()).rejects.toThrow(/did not answer/);
    await expect(gmail.accessToken()).resolves.toBe("tok");
  });
  it("drops the shared token when Gmail says it is no longer valid", async () => {
    let tokenCalls = 0;
    vi.stubGlobal("fetch", vi.fn(async (input: unknown) => {
      if (url(input).includes("oauth2")) return (tokenCalls++, token());
      return new Response("", { status: 401 });
    }));
    await expect(gmail.getJobMail()).rejects.toThrow("Gmail list error 401");
    await gmail.accessToken();
    expect(tokenCalls).toBe(2);
  });
});

describe("loaders fall back instead of hanging", () => {
  const meta = (id: string, subject: string) =>
    json({ id, internalDate: String(Date.parse("2026-11-20T10:00:00Z")), snippet: "", payload: { headers: [{ name: "Subject", value: subject }, { name: "From", value: "Ana <ana@acme.com>" }] } });

  it("job mail: a message that times out is skipped and the rest still show", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: unknown) => {
      const u = url(input);
      if (u.includes("oauth2")) return token();
      if (u.includes("/messages?")) return json({ messages: [{ id: "a", threadId: "t1" }, { id: "b", threadId: "t2" }] });
      if (u.includes("/messages/b")) return timedOut();
      return meta("a", "Interview availability");
    }));
    const mail = await gmail.getJobMail();
    expect(mail.map((m) => m.id)).toEqual(["a"]);
  });
  it("job mail: a list that times out becomes an error the card can show", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: unknown) => (url(input).includes("oauth2") ? token() : timedOut())));
    await expect(gmail.getJobMail()).rejects.toThrow("Gmail list did not answer within 10 seconds");
  });
  it("admissions: a list that times out becomes an error the card can show", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: unknown) => (url(input).includes("oauth2") ? token() : timedOut())));
    await expect(getAdmissions("2026-11-30")).rejects.toThrow("Gmail admissions did not answer within 10 seconds");
  });
  it("LinkedIn stats: a list that times out becomes an error the card can show", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: unknown) => (url(input).includes("oauth2") ? token() : timedOut())));
    await expect(gmail.getLinkedInMailStats()).rejects.toThrow("Gmail LinkedIn did not answer within 10 seconds");
  });
  it("discovered jobs: a timed-out alert search does not stop the newsletter jobs", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: unknown) => {
      const u = url(input);
      if (u.includes("oauth2")) return token();
      if (u.includes("alert")) return timedOut();
      if (u.includes("/messages?")) return json({ messages: [] });
      return timedOut();
    }));
    await expect(gmail.getDiscoveredJobs()).resolves.toMatchObject({ jobs: [] });
  });
  it("needs an answer: a hung thread read is cut off and the email stays open", async () => {
    const item = { id: "a", threadId: "t1", from: "", company: "Acme", subject: "Interview", snippet: "", date: "2026-11-01T10:00:00.000Z", status: "interview" as const };
    const file = path.join(await mkdtemp(path.join(os.tmpdir(), "answered-")), "dismissed-mail.json");
    const start = Date.now();
    const r = await getNeedsAnswer([item], vi.fn(hang) as unknown as typeof fetch, file, { token: "tok", timeoutMs: 30 });
    expect(Date.now() - start).toBeLessThan(2000);
    expect(r.open.map((m) => m.id)).toEqual(["a"]);
  });
});

describe("timeoutLogLine", () => {
  it("names the path and the number of other requests, and leaves out the query", () => {
    const line = gmail.timeoutLogLine("https://gmail.googleapis.com/gmail/v1/users/me/messages?q=from:secret%40x.com", 10000, 3, 10012);
    expect(line).toBe("[gmail] timed out: /gmail/v1/users/me/messages after 10012ms (limit 10000ms), 3 other Gmail requests in flight");
    expect(line).not.toContain("secret");
  });
  it("is logged when a request times out, and the page message is unchanged", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", vi.fn(timedOut));
    await expect(gmail.gmailJson("https://gmail.googleapis.com/gmail/v1/users/me/profile", "t")).rejects.toThrow("Gmail did not answer within 10 seconds");
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("timed out: /gmail/v1/users/me/profile"));
    warn.mockRestore();
  });
});
