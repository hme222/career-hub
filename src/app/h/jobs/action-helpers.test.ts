import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/hosted/auth", () => ({ requireUser: async () => ({ id: "user-1", email: "x@example.test" }), supabaseServer: async () => ({}) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { AI_OFF_MESSAGE } from "@/lib/hosted/chat-copy";
import { aiOffMessage, parseJobId, parseUuidField, settleCents } from "./action-helpers";

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

afterEach(() => vi.unstubAllEnvs());

describe("settleCents", () => {
  it("a usable reply settles at its actual cost", () => {
    expect(settleCents({ ok: true, actualCents: 1.7 }, 9)).toBe(1.7);
  });
  it("a billed failure settles at its cost when known, and at the reservation when not", () => {
    expect(settleCents({ ok: false, billed: true, actualCents: 2.4 }, 9)).toBe(2.4);
    expect(settleCents({ ok: false, billed: true }, 9)).toBe(9);
  });
  it("an unbilled error (no response arrived) settles 0", () => {
    expect(settleCents({ ok: false }, 9)).toBe(0);
    expect(settleCents({ ok: false, billed: false }, 9)).toBe(0);
  });
});

describe("parseJobId", () => {
  it("accepts a positive whole number and refuses anything else naming the field only", () => {
    expect(parseJobId(form({ id: "42" }))).toBe(42);
    for (const bad of ["0", "-1", "1.5", "abc", "1234567890123456", ""]) {
      expect(() => parseJobId(form({ id: bad })), bad).toThrow("Value for id is not valid.");
    }
    expect(() => parseJobId(form({}))).toThrow("Value for id is not valid.");
  });
});

describe("parseUuidField", () => {
  it("accepts a UUID in the named field and refuses anything else naming that field", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(parseUuidField(form({ letterId: id }), "letterId")).toBe(id);
    expect(() => parseUuidField(form({ letterId: "nope" }), "letterId")).toThrow("Value for letterId is not valid.");
    expect(() => parseUuidField(form({}), "draftId")).toThrow("Value for draftId is not valid.");
  });
});

describe("aiOffMessage", () => {
  it("returns the plain AI-off message when either cap is 0 and nothing when both are set", () => {
    expect(aiOffMessage()).toBe(AI_OFF_MESSAGE);
    vi.stubEnv("AI_CAP_PER_USER_CENTS", "500");
    expect(aiOffMessage()).toBe(AI_OFF_MESSAGE);
    vi.stubEnv("AI_CEILING_CENTS", "5000");
    expect(aiOffMessage()).toBeUndefined();
  });
});
