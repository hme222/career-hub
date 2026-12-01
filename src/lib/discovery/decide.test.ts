import { describe, expect, it } from "vitest";
import { blockersOf, decide, DECISION_LINE, DECISIONS, type Decision } from "./decide";

const d = (fit: number, reply: number, o: Partial<Parameters<typeof decide>[0]> = {}): Decision =>
  decide({ fit, reply, alreadyApplied: false, ...o });

describe("decide: the one apply/skip rule", () => {
  // Rows: fit 1..5. Columns: reply 1..5. Cold (no contact), years asked unknown, nothing blocking.
  const table: Record<number, Decision[]> = {
    1: ["Skip", "Skip", "Reach out first", "Apply now", "Apply now"],
    2: ["Skip", "Skip", "Reach out first", "Apply now", "Apply now"],
    3: ["Reach out first", "Reach out first", "Reach out first", "Apply now", "Apply now"],
    4: ["Find a contact first", "Find a contact first", "Find a contact first", "Apply now", "Apply now"],
    5: ["Find a contact first", "Find a contact first", "Find a contact first", "Apply now", "Apply now"],
  };
  for (const fit of [1, 2, 3, 4, 5]) {
    for (const reply of [1, 2, 3, 4, 5]) {
      it(`fit ${fit}, reply ${reply} -> ${table[fit][reply - 1]}`, () => {
        expect(d(fit, reply)).toBe(table[fit][reply - 1]);
      });
    }
  }

  it("never says Skip when fit is 4 or more, whatever the reply score", () => {
    for (const fit of [4, 5]) for (const reply of [1, 2, 3, 4, 5]) expect(d(fit, reply)).not.toBe("Skip");
  });

  it("skips only when both fit and reply are 2 or lower", () => {
    for (const fit of [1, 2, 3, 4, 5])
      for (const reply of [1, 2, 3, 4, 5]) expect(d(fit, reply) === "Skip").toBe(fit <= 2 && reply <= 2);
  });

  it("the example from her data: fit 4, reply 2 is not a skip", () => {
    expect(d(4, 2)).toBe("Find a contact first");
    expect(DECISION_LINE["Find a contact first"]).toMatch(/Good fit, hard to reach cold/);
  });

  it("says apply when the fit is good and the posting asks for 2 years or fewer", () => {
    expect(d(4, 2, { yearsAsked: 2 })).toBe("Apply now");
    expect(d(4, 2, { yearsAsked: 3 })).toBe("Find a contact first");
    expect(d(3, 2, { yearsAsked: 1 })).toBe("Reach out first");
  });

  it("with a contact or referral, the next step is to reach out, unless both scores are low", () => {
    expect(d(4, 5, { warm: true })).toBe("Reach out first");
    expect(d(3, 3, { warm: true })).toBe("Reach out first");
    expect(d(2, 2, { warm: true })).toBe("Skip");
  });

  it("a blocker (or a listing that looks fake) is a skip, except when the fit is 4 or more", () => {
    expect(d(3, 4, { blocked: true })).toBe("Skip");
    expect(d(4, 4, { blocked: true })).toBe("Reach out first");
    expect(d(5, 1, { blocked: true })).toBe("Reach out first");
  });

  it("labels jobs she already applied to as Already applied, never Skip", () => {
    for (const fit of [1, 3, 5]) for (const reply of [1, 3, 5]) expect(d(fit, reply, { alreadyApplied: true })).toBe("Already applied");
    expect(d(1, 1, { alreadyApplied: true, blocked: true })).toBe("Already applied");
  });

  it("has one plain line for every decision", () => {
    for (const k of DECISIONS) expect(DECISION_LINE[k].length).toBeGreaterThan(10);
  });
});

describe("blockersOf", () => {
  it("blocks 5+ years asked and contract work, and reads the ghost check only when there is posting text", () => {
    expect(blockersOf({ yearsAsked: 5, employment: "full-time", text: null })).toEqual({ years: true, interim: false, ghost: false });
    expect(blockersOf({ yearsAsked: 4, employment: "interim", text: null })).toEqual({ years: false, interim: true, ghost: false });
    expect(blockersOf({ yearsAsked: null, employment: "full-time", text: null }).ghost).toBe(false);
    expect(blockersOf({ yearsAsked: null, employment: "full-time", text: "Join our talent pool for future opportunities." }).ghost).toBe(true);
  });
});
