import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";
import { memoryStores } from "@/lib/stores/memory";
import type { Stores } from "@/lib/stores/types";
import { MAX_VOICE_EXAMPLE_CHARS, MAX_VOICE_EXAMPLES, voiceContext } from "./voice-context";

const posting = { employerDomain: "", postingUrl: "", source: "manual", stage: "applied" } as const;

let clock: number;
let stores: Stores;
const tick = () => (clock += 60_000);

beforeEach(() => {
  clock = Date.parse("2026-11-01T09:00:00Z");
  stores = memoryStores({ now: () => new Date(clock) });
});

async function job(u: string, company = "Acme"): Promise<number> {
  return (await stores.pipeline.add(u, { ...posting, title: "UX", company })).id;
}
/** Creates and approves a follow-up draft, each step one clock tick later. */
async function approvedDraft(u: string, pipelineId: number, body: string) {
  tick();
  const d = await stores.drafts.create(u, pipelineId, body);
  tick();
  return stores.drafts.approve(u, d.id);
}
async function approvedLetter(u: string, pipelineId: number, body: string) {
  tick();
  const d = await stores.coverLetters.create(u, pipelineId, body);
  tick();
  return stores.coverLetters.approve(u, d.id);
}

describe("voiceContext", () => {
  it("is off by default: no examples even with approved drafts, and the sample still comes through", async () => {
    const id = await job("a");
    await approvedDraft("a", id, "approved one");
    expect(await voiceContext("a", stores)).toEqual({ examples: [] });
    await stores.voice.save("a", "  my sample  ");
    expect(await voiceContext("a", stores)).toEqual({ sample: "my sample", examples: [] });
  });

  it("with the setting on: at most 3, newest approval first, across drafts and letters", async () => {
    await stores.voice.setLearn("a", true);
    const id = await job("a");
    await approvedDraft("a", id, "draft 1");
    await approvedLetter("a", id, "letter 2");
    await approvedDraft("a", id, "draft 3");
    await approvedLetter("a", id, "letter 4");
    const ctx = await voiceContext("a", stores);
    expect(MAX_VOICE_EXAMPLES).toBe(3);
    expect(ctx.examples).toEqual(["letter 4", "draft 3", "letter 2"]);
    expect(ctx.sample).toBeUndefined();
  });

  it("orders by approval time, not creation time", async () => {
    await stores.voice.setLearn("a", true);
    const id = await job("a");
    tick();
    const early = await stores.drafts.create("a", id, "created first, approved last");
    await approvedLetter("a", id, "created second, approved first");
    tick();
    await stores.drafts.approve("a", early.id);
    expect((await voiceContext("a", stores)).examples).toEqual(["created first, approved last", "created second, approved first"]);
  });

  it("trims each example and cuts it to 800 characters", async () => {
    await stores.voice.setLearn("a", true);
    const id = await job("a");
    await approvedLetter("a", id, `   ${"x".repeat(2000)}   `);
    await approvedDraft("a", id, "  short  ");
    const { examples } = await voiceContext("a", stores);
    expect(MAX_VOICE_EXAMPLE_CHARS).toBe(800);
    expect(examples).toEqual(["short", "x".repeat(800)]);
  });

  it("never uses unapproved drafts or letters, including ones edited back to draft after approval", async () => {
    await stores.voice.setLearn("a", true);
    const id = await job("a");
    tick();
    await stores.drafts.create("a", id, "never approved draft");
    tick();
    await stores.coverLetters.create("a", id, "never approved letter");
    const reverted = await approvedDraft("a", id, "approved then edited");
    tick();
    await stores.drafts.edit("a", reverted.id, "edited back to draft");
    await approvedLetter("a", id, "the only approved one");
    const { examples } = await voiceContext("a", stores);
    expect(examples).toEqual(["the only approved one"]);
  });

  it("uses only the caller's own approved texts: user B's never appear for user A", async () => {
    await stores.voice.setLearn("a", true);
    await stores.voice.setLearn("b", true);
    await stores.voice.save("b", "b-sample");
    const bJob = await job("b", "BetaCo");
    await approvedDraft("b", bJob, "b-secret-draft");
    await approvedLetter("b", bJob, "b-secret-letter");
    const aJob = await job("a");
    await approvedDraft("a", aJob, "a-own-draft");
    const a = await voiceContext("a", stores);
    expect(a).toEqual({ examples: ["a-own-draft"] });
    expect(JSON.stringify(a)).not.toMatch(/b-secret|b-sample/);
  });

  it("turning the setting off again drops the examples", async () => {
    const id = await job("a");
    await approvedDraft("a", id, "approved");
    await stores.voice.setLearn("a", true);
    expect((await voiceContext("a", stores)).examples).toEqual(["approved"]);
    await stores.voice.setLearn("a", false);
    expect((await voiceContext("a", stores)).examples).toEqual([]);
  });

  it("reads only the stores: no model, no cap, no outbound client, no owner-only module", () => {
    const src = readFileSync(`${__dirname}/voice-context.ts`, "utf8");
    expect(src).not.toMatch(/lib\/ai\/|hosted\/cap|\.\/cap["']|usage-client|fetch\(|node:fs|node:sqlite/);
  });
});
