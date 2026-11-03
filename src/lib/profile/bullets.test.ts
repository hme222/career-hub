import { describe, expect, it } from "vitest";
import { reviewBullets } from "./bullets";

describe("reviewBullets", () => {
  it("passes a bullet with a number", () => {
    expect(reviewBullets(["Introduced digital tracking across seven aid stations, cutting resupply time 85%."])).toEqual([]);
  });

  it("flags a duty opener with no result", () => {
    const [f] = reviewBullets(["Responsible for coordinating the office schedule"]);
    expect(f.flags).toEqual(["duty-opener", "no-result"]);
    expect(f.message).toContain("Accomplished [X] as measured by [Y] by doing [Z]");
  });

  it("accepts an outcome verb when no number exists", () => {
    expect(reviewBullets(["Built a digital filing queue that replaced the paper detour"])).toEqual([]);
  });

  it("flags long bullets and strips bullet markers", () => {
    const long = "• " + "word ".repeat(45) + "saved time";
    const [f] = reviewBullets([long]);
    expect(f.flags).toContain("too-long");
    expect(f.start.startsWith("word")).toBe(true);
  });

  it("skips empty lines and reports original indexes", () => {
    const r = reviewBullets(["", "Helped with filing"]);
    expect(r.map((x) => x.index)).toEqual([1]);
  });
});
