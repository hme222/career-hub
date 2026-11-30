import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { getNeedsAnswer, hiddenReason, splitNeedsAnswer, threadState } from "./answered";
import type { MailItem, MailStatus } from "./gmail";

vi.mock("./gmail", async (orig) => ({ ...(await orig<typeof import("./gmail")>()), accessToken: async () => "tok" }));

const tmpFile = async () => path.join(await mkdtemp(path.join(os.tmpdir(), "answered-")), "dismissed-mail.json");

const msg = (id: string, iso: string, sent = false) => ({ id, internalDate: String(Date.parse(iso)), labelIds: sent ? ["SENT"] : ["INBOX"] });
const draft = (id: string, iso: string, label = "DRAFT") => ({ id, internalDate: String(Date.parse(iso)), labelIds: [label] });

describe("answered rule", () => {
  it("finds the newest incoming and newest sent message", () => {
    const s = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true), msg("c", "2026-11-01T12:00:00Z")]);
    expect(s).toEqual({ lastIncomingId: "c", lastIncoming: "2026-11-01T12:00:00.000Z", lastSent: "2026-11-02T10:00:00.000Z" });
  });
  it("hides a thread you replied to", () => {
    expect(hiddenReason(threadState([msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true)]))).toBe("replied");
  });
  it("shows it again when they write after your reply", () => {
    expect(hiddenReason(threadState([msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true), msg("c", "2026-11-03T10:00:00Z")]))).toBeNull();
  });
  it("hides a thread marked done, and shows it again on a newer message", () => {
    const s = threadState([msg("a", "2026-11-01T10:00:00Z")]);
    expect(hiddenReason(s, "2026-11-02T00:00:00.000Z")).toBe("done");
    const later = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("c", "2026-11-03T10:00:00Z")]);
    expect(hiddenReason(later, "2026-11-02T00:00:00.000Z")).toBeNull();
  });
  it("prefers replied over done, and never hides a thread with no incoming mail", () => {
    const s = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("b", "2026-11-02T10:00:00Z", true)]);
    expect(hiddenReason(s, "2026-11-05T00:00:00.000Z")).toBe("replied");
    expect(hiddenReason(threadState([msg("b", "2026-11-02T10:00:00Z", true)]))).toBeNull();
  });
});

const item = (id: string, threadId: string, date: string, status: MailStatus = "interview"): MailItem =>
  ({ id, threadId, from: "Ana <ana@acme.com>", company: "Acme", subject: "Interview", snippet: "", date, status });

describe("done is tied to the message you saw", () => {
  it("hides when Done was recorded against their newest message", () => {
    expect(hiddenReason(threadState([msg("a", "2026-11-01T10:00:00Z")]), "2026-11-01T10:00:00.000Z")).toBe("done");
  });
  it("keeps a message that arrived after the one you marked done open", () => {
    const s = threadState([msg("a", "2026-11-01T09:00:00Z"), msg("b", "2026-11-01T11:00:00Z")]);
    expect(hiddenReason(s, "2026-11-01T09:00:00.000Z")).toBeNull();
  });
});

describe("drafts are not company messages", () => {
  it("a draft after your reply does not bring the thread back", () => {
    const s = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("s", "2026-11-02T10:00:00Z", true), draft("d", "2026-11-03T10:00:00Z")]);
    expect(hiddenReason(s)).toBe("replied");
  });
  it("a draft or scheduled message never becomes the row's newest incoming message", () => {
    const s = threadState([msg("a", "2026-11-01T10:00:00Z"), draft("d", "2026-11-03T10:00:00Z"), draft("q", "2026-11-04T10:00:00Z", "SCHEDULED")]);
    expect(s.lastIncomingId).toBe("a");
  });
});

describe("needs an answer split", () => {
  it("keeps an email open when its thread could not be read", () => {
    const r = splitNeedsAnswer([item("a", "t1", "2026-11-01T10:00:00.000Z")], new Map([["t1", null]]), {});
    expect(r.open.map((m) => m.id)).toEqual(["a"]);
    expect(r.hidden).toEqual([]);
  });
  it("moves replied and done threads to hidden, with the reason", () => {
    const replied = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("s", "2026-11-02T10:00:00Z", true)]);
    const quiet = threadState([msg("b", "2026-11-01T10:00:00Z")]);
    const r = splitNeedsAnswer(
      [item("a", "t1", "2026-11-01T10:00:00.000Z"), item("b", "t2", "2026-11-01T10:00:00.000Z", "offer")],
      new Map([["t1", replied], ["t2", quiet]]),
      { t2: "2026-11-05T00:00:00.000Z" },
    );
    expect(r.open).toEqual([]);
    expect(r.hidden.map((h) => [h.m.threadId, h.reason])).toEqual([["t1", "replied"], ["t2", "done"]]);
  });
  it("shows one row per thread, pointing at their newest message, and ignores other statuses", () => {
    const s = threadState([msg("a", "2026-11-01T10:00:00Z"), msg("c", "2026-11-03T10:00:00Z")]);
    const r = splitNeedsAnswer(
      [item("a", "t1", "2026-11-01T10:00:00.000Z"), item("c", "t1", "2026-11-03T10:00:00.000Z"), item("z", "t9", "2026-11-03T10:00:00.000Z", "rejected")],
      new Map([["t1", s]]),
      {},
    );
    expect(r.open.map((m) => [m.id, m.date])).toEqual([["c", "2026-11-03T10:00:00.000Z"]]);
  });
  it("getNeedsAnswer keeps the email when Gmail errors", async () => {
    const failing = vi.fn(async () => new Response("", { status: 500 }));
    const r = await getNeedsAnswer([item("a", "t1", "2026-11-01T10:00:00.000Z")], failing as unknown as typeof fetch, await tmpFile());
    expect(r.open.map((m) => m.id)).toEqual(["a"]);
    expect(failing).toHaveBeenCalledWith(expect.stringContaining("/threads/t1?format=minimal"), expect.anything());
  });
  it("getNeedsAnswer keeps the email when the request throws", async () => {
    const throwing = vi.fn(async () => { throw new Error("offline"); });
    const r = await getNeedsAnswer([item("a", "t1", "2026-11-01T10:00:00.000Z")], throwing as unknown as typeof fetch, await tmpFile());
    expect(r.open.map((m) => m.id)).toEqual(["a"]);
  });
});
