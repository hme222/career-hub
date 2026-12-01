import { describe, expect, it } from "vitest";
import { answerApplied, answerBest, answerProfile, detectIntent } from "./ask";
import type { PipelineRecord } from "@/lib/jobs/types";

describe("detectIntent", () => {
  it("routes plain questions to a topic", () => {
    expect(detectIntent("Where do my applications stand?")).toBe("applied");
    expect(detectIntent("what are my best matches")).toBe("best");
    expect(detectIntent("Who has replied?")).toBe("waiting");
    expect(detectIntent("which jobs rejected me")).toBe("closed");
    expect(detectIntent("how is my portfolio doing")).toBe("portfolio");
    expect(detectIntent("any contract roles?")).toBe("interim");
    expect(detectIntent("what is missing from my profile")).toBe("profile");
    expect(detectIntent("tell me a joke")).toBe("help");
  });
});

const job = (stage: PipelineRecord["stage"], i: number): PipelineRecord => ({ id: i, title: `T${i}`, company: `C${i}`, employerDomain: "", postingUrl: "", source: "manual", stage, jobKey: `k${i}`, createdAt: "", updatedAt: "", appliedOn: "2026-11-01" });

describe("answers", () => {
  it("counts applications by stage", () => {
    expect(answerApplied([job("applied", 1), job("closed", 2), job("saved", 3)])[0]).toBe("1 application out, 1 closed, 1 saved for later.");
  });
  it("says so when nothing matches", () => {
    expect(answerBest([], true, 0)).toEqual(["Nothing scores 3 or higher right now."]);
    expect(answerBest([], true, 0, 2)[0]).toBe("Nothing without a blocker scores 3 or higher right now. 2 jobs score 3 or higher but have a blocker; the dashboard lists them with the reason.");
    expect(answerProfile([])).toEqual(["Nothing is missing from your profile."]);
  });
});
