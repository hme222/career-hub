import { describe, expect, it } from "vitest";
import { PIPELINE_STAGES } from "@/lib/jobs/types";
import { negotiationEligibility, negotiationOpen, NEGOTIATION_INPUTS_MISSING, NEGOTIATION_STAGE_MISSING } from "./negotiation";

describe("negotiation eligibility", () => {
  it("opens only at the interview and offer stages", () => {
    expect(PIPELINE_STAGES.filter(negotiationOpen)).toEqual(["interview", "offer"]);
  });

  it("refuses an earlier or closed stage, naming the stages", () => {
    const r = negotiationEligibility({ stage: "applied" }, { goals: "More PTO" });
    expect(r).toEqual({ eligible: false, reason: NEGOTIATION_STAGE_MISSING });
    expect(NEGOTIATION_STAGE_MISSING).toMatch(/interview or offer stage/);
  });

  it("needs at least one non-blank input among base, other and goals", () => {
    expect(negotiationEligibility({ stage: "offer" }, {})).toEqual({ eligible: false, reason: NEGOTIATION_INPUTS_MISSING });
    expect(negotiationEligibility({ stage: "offer" }, { base: " ", other: "\n", goals: "" })).toEqual({ eligible: false, reason: NEGOTIATION_INPUTS_MISSING });
    for (const k of ["base", "other", "goals"]) expect(negotiationEligibility({ stage: "interview" }, { [k]: "x" })).toEqual({ eligible: true });
  });

  it("the stage reason comes first when both are missing", () => {
    expect(negotiationEligibility({ stage: "saved" }, {})).toEqual({ eligible: false, reason: NEGOTIATION_STAGE_MISSING });
  });
});
