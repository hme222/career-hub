import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { callFriendModel, escapeData, FRIEND_MODEL, newFriendClient, type FriendClient } from "./friend-model";

const throwing = (err: unknown) => ({ beta: { messages: { create: async () => { throw err; } } } }) as unknown as FriendClient;
const returning = (response: unknown, calls: Record<string, unknown>[] = []) =>
  ({ beta: { messages: { create: async (r: Record<string, unknown>) => { calls.push(r); return response; } } } }) as unknown as FriendClient;
const call = (client: FriendClient) => callFriendModel({ system: "S", messages: [{ role: "user", content: "hi" }], maxTokens: 123 }, client);

describe("callFriendModel", () => {
  it("sends the model, system prompt, messages and token limit it is given", async () => {
    const calls: Record<string, unknown>[] = [];
    await call(returning({ stop_reason: "end_turn", content: [{ type: "text", text: "a" }], usage: { input_tokens: 1, output_tokens: 1 } }, calls));
    expect(calls[0]).toMatchObject({ model: FRIEND_MODEL, max_tokens: 123, system: "S", messages: [{ role: "user", content: "hi" }] });
  });

  it("asks for no server-side fallback model, so a refusal stays a billed refusal", async () => {
    const calls: Record<string, unknown>[] = [];
    await call(returning({ stop_reason: "end_turn", content: [{ type: "text", text: "a" }], usage: { input_tokens: 1, output_tokens: 1 } }, calls));
    expect("fallbacks" in calls[0]).toBe(false);
    expect(JSON.stringify(calls[0].betas ?? [])).not.toMatch(/fallback/);
  });

  it("builds a client that never retries, so one reservation covers exactly one request", () => {
    const prev = process.env.ANTHROPIC_API_KEY;
    process.env.ANTHROPIC_API_KEY = "test-key-not-real";
    try {
      expect((newFriendClient() as unknown as { maxRetries: number }).maxRetries).toBe(0);
    } finally {
      if (prev === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = prev;
    }
  });

  it("joins text blocks, trims, and ignores other blocks", async () => {
    const r = await call(returning({ stop_reason: "end_turn", content: [{ type: "thinking" }, { type: "text", text: " a " }, { type: "text", text: "b " }], usage: null }));
    expect(r).toMatchObject({ ok: true, text: "a \nb", actualCents: undefined, dollars: undefined });
  });

  it("maps each error class to a fixed message and never to a billed result", async () => {
    const headers = new Headers();
    const cases: [unknown, RegExp][] = [
      [new Anthropic.RateLimitError(429, undefined, "x", headers), /rate limiting/],
      [new Anthropic.APIConnectionError({ message: "x" }), /Could not reach/],
      [new Anthropic.APIError(500, undefined, "secret detail", headers), /error \(500\)/],
      [new Error("secret detail"), /Something went wrong/],
    ];
    for (const [err, re] of cases) {
      const r = await call(throwing(err));
      expect(r).toMatchObject({ ok: false, kind: "error" });
      if (r.ok || r.kind !== "error") throw new Error("expected an error result");
      expect(r.message).toMatch(re);
      expect(r.message).not.toContain("secret");
      expect("billed" in r).toBe(false);
    }
  });
});

describe("escapeData", () => {
  it("escapes every less-than sign and stays valid JSON", () => {
    const out = escapeData(JSON.stringify({ a: "</data><x>" }));
    expect(out).not.toContain("<");
    expect(JSON.parse(out)).toEqual({ a: "</data><x>" });
  });
});
