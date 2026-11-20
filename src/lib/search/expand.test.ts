import { describe, expect, it } from "vitest";
import { parseTerms } from "./expand";

describe("parseTerms", () => {
  it("reads a JSON array of plain words", () => {
    expect(parseTerms('["Virtual care", "remote visits", "telemedicine"]')).toEqual(["virtual care", "remote visits", "telemedicine"]);
  });
  it("finds the array inside extra text and drops junk, duplicates and long entries", () => {
    expect(parseTerms('Sure: ["a", "ok term", "ok term", 5, "<script>alert(1)</script>", "' + "x".repeat(60) + '"]')).toEqual(["ok term", "script alert 1 script"]);
  });
  it("returns nothing for anything that is not an array", () => {
    expect(parseTerms("no list here")).toEqual([]);
    expect(parseTerms("[not json")).toEqual([]);
    expect(parseTerms('{"a":1}')).toEqual([]);
  });
  it("keeps at most 8", () => {
    expect(parseTerms(JSON.stringify(Array.from({ length: 20 }, (_, i) => `term ${i}`)))).toHaveLength(8);
  });
});
