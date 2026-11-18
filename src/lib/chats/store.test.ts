import { mkdtemp, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { appendTurn, deleteChat, getChat, listChats } from "./store";

const tmp = async () => path.join(await mkdtemp(path.join(os.tmpdir(), "chats-")), "chats.json");
const turn = (q: string) => ({ question: q, lines: ["answer"], source: "claude" as const });

describe("chat store", () => {
  it("starts a chat, adds follow-ups to it, and keeps the file private", async () => {
    const f = await tmp();
    const id = await appendTurn(null, turn("Where do my applications stand?"), new Date("2026-11-18T10:00:00Z"), f);
    expect(await appendTurn(id, turn("And the closed ones?"), new Date("2026-11-18T10:05:00Z"), f)).toBe(id);
    const c = await getChat(id, f);
    expect(c?.turns.map((t) => t.question)).toEqual(["Where do my applications stand?", "And the closed ones?"]);
    expect(c?.title).toBe("Where do my applications stand?");
    expect(((await stat(f)).mode & 0o777).toString(8)).toBe("600");
  });
  it("lists newest chat first with a count", async () => {
    const f = await tmp();
    await appendTurn(null, turn("first"), new Date("2026-11-17T00:00:00Z"), f);
    await appendTurn(null, turn("second"), new Date("2026-11-18T00:00:00Z"), f);
    const l = await listChats(f);
    expect(l.map((c) => c.title)).toEqual(["second", "first"]);
    expect(l[0]).toMatchObject({ count: 1, claude: true });
  });
  it("starts a new chat when the id is unknown, and deletes", async () => {
    const f = await tmp();
    const id = await appendTurn("nope", turn("hello"), new Date(), f);
    expect(id).not.toBe("nope");
    await deleteChat(id, f);
    expect(await listChats(f)).toEqual([]);
  });
  it("shortens a long title", async () => {
    const f = await tmp();
    await appendTurn(null, turn("x".repeat(200)), new Date(), f);
    expect((await listChats(f))[0].title.length).toBeLessThanOrEqual(70);
  });
});
