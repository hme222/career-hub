import { describe, expect, it } from "vitest";
import { numberNote, unsupportedNumbers } from "./check-numbers";

const data = JSON.stringify({ today: "2026-12-07", counts: { sent: 4, waiting: 2 }, pipeline: [{ title: "Designer", appliedOn: "2026-11-20", chanceOfReply1to5: 3 }] });

describe("unsupportedNumbers", () => {
  it("accepts numbers that are in the data", () => {
    expect(unsupportedNumbers("You have 4 sent and 2 waiting.", data, "how many")).toEqual([]);
  });
  it("accepts a date written the way the data writes it", () => {
    expect(unsupportedNumbers("Applied on 2026-11-20 with a 3/5 reply chance.", data, "x")).toEqual([]);
  });
  it("flags a number that is not in the data", () => {
    expect(unsupportedNumbers("You have 8 applications out.", data, "how many")).toEqual(["8"]);
  });
  it("flags each unsupported number once, in order", () => {
    expect(unsupportedNumbers("Around 12 jobs, then 12 more, and 9 replies.", data, "x")).toEqual(["12", "9"]);
  });
  it("accepts a number the person typed in the question", () => {
    expect(unsupportedNumbers("Over the last 14 days, none.", data, "what happened in the last 14 days")).toEqual([]);
  });
  it("ignores list markers at the start of a line", () => {
    expect(unsupportedNumbers("1. Designer\n2. Researcher", data, "x")).toEqual([]);
  });
  it("strips thousands separators and checks the value", () => {
    expect(unsupportedNumbers("Pay is $147,000.", JSON.stringify({ pay: 147000 }), "x")).toEqual([]);
    expect(unsupportedNumbers("Pay is $150,000.", JSON.stringify({ pay: 147000 }), "x")).toEqual(["150000"]);
  });
  it("returns nothing when the answer has no numbers", () => {
    expect(unsupportedNumbers("Nothing is waiting on you.", data, "x")).toEqual([]);
  });
});

describe("numberNote", () => {
  it("is empty when every figure is supported", () => expect(numberNote([])).toBeUndefined());
  it("names one figure", () => expect(numberNote(["8"])).toBe("Check this figure: 8 is not in the data that was sent to Claude. The dashboard has the real numbers."));
  it("names several figures", () => expect(numberNote(["8", "9"])).toContain("Check these figures: 8, 9 are not in the data"));
});
