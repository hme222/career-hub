import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CAP_REFUSAL, capConfig, capDeps, estimateCents, withAiBudget } from "./cap";
import { INPUT_PER_M, OUTPUT_PER_M } from "../ai/ask-claude";

const KEYS = ["AI_CAP_PER_USER_CENTS", "AI_CEILING_CENTS"] as const;

beforeEach(() => {
  for (const k of KEYS) delete process.env[k];
});
afterEach(() => {
  for (const k of KEYS) delete process.env[k];
  vi.restoreAllMocks();
});

function setCaps(perUser: string, ceiling: string) {
  process.env.AI_CAP_PER_USER_CENTS = perUser;
  process.env.AI_CEILING_CENTS = ceiling;
}

describe("capConfig", () => {
  it("defaults to 0 when unset", () => {
    expect(capConfig()).toEqual({ perUserCents: 0, ceilingCents: 0 });
  });

  it("reads whole-number cents", () => {
    setCaps("250", "250");
    expect(capConfig()).toEqual({ perUserCents: 250, ceilingCents: 250 });
  });

  it("reads valid values", () => {
    setCaps("150", "5000");
    expect(capConfig()).toEqual({ perUserCents: 150, ceilingCents: 5000 });
  });

  it.each(["", "  ", "-5", "abc", "NaN", "Infinity", "12abc", "1.5", "1e3", "5 5", "0x10", "99999999999999999999"])("treats %j as 0", (v) => {
    setCaps(v, v);
    expect(capConfig()).toEqual({ perUserCents: 0, ceilingCents: 0 });
  });
});

describe("estimateCents", () => {
  const cost = (inTokens: number, outTokens: number) => ((inTokens * INPUT_PER_M + outTokens * OUTPUT_PER_M) / 1_000_000) * 100;

  it("grows with input size", () => {
    expect(estimateCents("x".repeat(4_000_000), 1000)).toBeGreaterThan(estimateCents("x".repeat(1000), 1000));
  });

  it("counts UTF-8 bytes, not UTF-16 characters, as the input-token upper bound", () => {
    // Emoji are 2 UTF-16 units and 4 bytes; CJK characters are 1 unit and 3 bytes. A tokenizer can spend a
    // token per byte on text like this, so the estimate must cover the byte count.
    const emoji = "😀".repeat(50_000);
    const cjk = "職務経歴".repeat(25_000);
    for (const text of [emoji, cjk, emoji + cjk]) {
      const bytes = Buffer.byteLength(text, "utf8");
      expect(bytes).toBeGreaterThan(text.length);
      expect(estimateCents(text, 4000)).toBeGreaterThanOrEqual(cost(bytes, 4000));
      expect(estimateCents(text, 4000)).toBe(estimateCents("a".repeat(bytes), 4000));
    }
  });

  it("is never below the actual cost at max output when each token is at least one byte", () => {
    for (const text of ["", "hello", "x".repeat(5000), "é".repeat(120_000)]) {
      const maxOut = 4000;
      const tokens = Buffer.byteLength(text, "utf8");
      expect(estimateCents(text, maxOut)).toBeGreaterThanOrEqual(cost(tokens, maxOut));
    }
  });

  it("always returns a whole number, rounding up", () => {
    for (const [t, o] of [["a", 1], ["b".repeat(333), 7], ["c".repeat(12345), 999.9], ["", 10], ["x".repeat(100), Number.NaN]] as const) {
      const e = estimateCents(t, o);
      expect(Number.isInteger(e)).toBe(true);
      expect(e).toBeGreaterThanOrEqual(1);
    }
  });

  it("is a whole number of cents and at least 1 for any real call", () => {
    const e = estimateCents("0123456789", 10);
    expect(Number.isInteger(e)).toBe(true);
    expect(e).toBeGreaterThanOrEqual(1);
  });
});

describe("withAiBudget", () => {
  function deps(reserveResult: boolean) {
    return {
      reserve: vi.fn(async () => reserveResult),
      settle: vi.fn(async () => {}),
    };
  }

  it("refuses without calling reserve or run when the per-user cap is 0", async () => {
    setCaps("0", "5000");
    const d = deps(true);
    const run = vi.fn();
    const r = await withAiBudget(d, 5, run);
    expect(r.ok).toBe(false);
    expect(run).not.toHaveBeenCalled();
    expect(d.reserve).not.toHaveBeenCalled();
    expect(d.settle).not.toHaveBeenCalled();
  });

  it("refuses when the ceiling is 0 (unset env)", async () => {
    const d = deps(true);
    const run = vi.fn();
    const r = await withAiBudget(d, 5, run);
    expect(r.ok).toBe(false);
    expect(run).not.toHaveBeenCalled();
  });

  it("returns a plain message with no amounts when reserve says no", async () => {
    setCaps("150", "5000");
    const d = deps(false);
    const run = vi.fn();
    const r = await withAiBudget(d, 7, run);
    expect(d.reserve).toHaveBeenCalledWith(7, 150, 5000);
    expect(run).not.toHaveBeenCalled();
    expect(d.settle).not.toHaveBeenCalled();
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message.length).toBeGreaterThan(0);
      expect(r.message).not.toMatch(/\$|\d|cents|other (users|people)|everyone|ceiling/i);
    }
  });

  it("fails closed with the cap refusal, and never runs the call, when reserve throws", async () => {
    setCaps("150", "5000");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = { reserve: vi.fn(async () => { throw new Error("reserve_ai_usage failed"); }), settle: vi.fn(async () => {}) };
    const run = vi.fn();
    const r = await withAiBudget(d, 7, run);
    expect(r).toEqual({ ok: false, message: CAP_REFUSAL });
    expect(run).not.toHaveBeenCalled();
    expect(d.settle).not.toHaveBeenCalled();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(spy.mock.calls)).not.toMatch(/\b150\b|\b5000\b|\b7\b/);
  });

  it("fails closed with the cap refusal when the usage client cannot be built (no service-role key)", async () => {
    setCaps("150", "5000");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const run = vi.fn();
    const r = await withAiBudget(() => { throw new Error("The AI usage client is not configured on the server."); }, 7, run);
    expect(r).toEqual({ ok: false, message: CAP_REFUSAL });
    expect(run).not.toHaveBeenCalled();
  });

  it("runs after reserving, then settles with the actual cents", async () => {
    setCaps("150", "5000");
    const d = deps(true);
    const r = await withAiBudget(d, 7, async () => ({ result: "answer", actualCents: 3 }));
    expect(r).toEqual({ ok: true, value: "answer" });
    expect(d.settle).toHaveBeenCalledTimes(1);
    expect(d.settle).toHaveBeenCalledWith(7, 3);
  });

  it("rounds a fractional actual up to whole cents", async () => {
    setCaps("150", "5000");
    const d = deps(true);
    await withAiBudget(d, 7, async () => ({ result: "x", actualCents: 3.4 }));
    expect(d.settle).toHaveBeenCalledWith(7, 4);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])("settles the full reservation when actual is %s", async (bad) => {
    setCaps("150", "5000");
    const d = deps(true);
    await withAiBudget(d, 7, async () => ({ result: "x", actualCents: bad }));
    expect(d.settle).toHaveBeenCalledWith(7, 7);
  });

  it("settles 0 when actual is negative", async () => {
    setCaps("150", "5000");
    const d = deps(true);
    await withAiBudget(d, 7, async () => ({ result: "x", actualCents: -2 }));
    expect(d.settle).toHaveBeenCalledWith(7, 0);
  });

  it("rounds a fractional estimate up and settles with the same reserved number", async () => {
    setCaps("150", "5000");
    const d = deps(true);
    await withAiBudget(d, 6.2, async () => ({ result: "x", actualCents: 3 }));
    expect(d.reserve).toHaveBeenCalledWith(7, 150, 5000);
    expect(d.settle).toHaveBeenCalledWith(7, 3);
  });

  it("releases the rounded reservation when run throws on a fractional estimate", async () => {
    setCaps("150", "5000");
    const d = deps(true);
    await expect(withAiBudget(d, 6.2, async () => { throw new Error("x"); })).rejects.toThrow("x");
    expect(d.settle).toHaveBeenCalledWith(7, 0);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, -3, 0])("refuses without reserving when the estimate is %s", async (bad) => {
    setCaps("150", "5000");
    const d = deps(true);
    const run = vi.fn();
    const r = await withAiBudget(d, bad, run);
    expect(r.ok).toBe(false);
    expect(d.reserve).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("settles with 0 and rethrows the original error when run throws", async () => {
    setCaps("150", "5000");
    const d = deps(true);
    const boom = new Error("boom");
    await expect(
      withAiBudget(d, 7, async () => {
        throw boom;
      }),
    ).rejects.toBe(boom);
    expect(d.settle).toHaveBeenCalledWith(7, 0);
  });

  it("still rethrows the run error if releasing the reservation also fails", async () => {
    setCaps("150", "5000");
    vi.spyOn(console, "error").mockImplementation(() => {});
    const d = { reserve: vi.fn(async () => true), settle: vi.fn(async () => { throw new Error("db down"); }) };
    const boom = new Error("boom");
    await expect(
      withAiBudget(d, 7, async () => {
        throw boom;
      }),
    ).rejects.toBe(boom);
  });

  it("returns the value, and logs without values, when settle fails after a good run", async () => {
    setCaps("150", "5000");
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = { reserve: vi.fn(async () => true), settle: vi.fn(async () => { throw new Error("db down"); }) };
    const r = await withAiBudget(d, 7, async () => ({ result: "answer", actualCents: 3 }));
    expect(r).toEqual({ ok: true, value: "answer" });
    expect(spy).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(spy.mock.calls);
    expect(logged).not.toContain("answer");
    expect(logged).not.toMatch(/\b150\b|\b5000\b/);
  });
});

const UID = "11111111-1111-4111-8111-111111111111";
describe("capDeps", () => {
  it("calls reserve_ai_usage with the documented argument names and returns the boolean", async () => {
    const rpc = vi.fn(async () => ({ data: true, error: null }));
    expect(await capDeps({ rpc }, UID).reserve(7, 150, 5000)).toBe(true);
    expect(rpc).toHaveBeenCalledWith("reserve_ai_usage", { p_user_id: UID, est_cents: 7, per_user_cap: 150, ceiling: 5000 });
  });

  it("treats a non-true answer as a refusal", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    expect(await capDeps({ rpc }, UID).reserve(7, 150, 5000)).toBe(false);
  });

  it("calls settle_ai_usage with reserved and actual", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: null }));
    await capDeps({ rpc }, UID).settle(7, 3);
    expect(rpc).toHaveBeenCalledWith("settle_ai_usage", { p_user_id: UID, reserved: 7, actual: 3 });
  });

  it("throws an error that names the function but not the arguments when rpc fails", async () => {
    const rpc = vi.fn(async () => ({ data: null, error: { message: "secret detail 9999" } }));
    const err = await capDeps({ rpc }, UID).reserve(7, 150, 5000).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toContain("reserve_ai_usage");
    expect((err as Error).message).not.toMatch(/9999|\b150\b|\b5000\b/);
  });
});
