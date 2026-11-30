import { describe, expect, it } from "vitest";
import { coverLetterEligibility } from "./cover-letters";

const role = { employer: "Clinic Co", title: "UX Designer", start: "2021" };

describe("coverLetterEligibility", () => {
  it("is eligible with posting text and at least one past role or one skill", () => {
    expect(coverLetterEligibility({ description: "Design tools." }, { experience: [role], skills: [] })).toEqual({ eligible: true });
    expect(coverLetterEligibility({ description: "Design tools." }, { experience: [], skills: ["Figma"] })).toEqual({ eligible: true });
  });

  it("names what to add when the posting text is blank, the profile is empty, or both", () => {
    expect(coverLetterEligibility({ description: "  \n" }, { experience: [role], skills: [] })).toEqual({ eligible: false, reason: "Add the posting text to this job first." });
    expect(coverLetterEligibility({}, { experience: [role] })).toMatchObject({ eligible: false, reason: "Add the posting text to this job first." });
    expect(coverLetterEligibility({ description: "Design tools." }, { experience: [], skills: ["  "] })).toEqual({ eligible: false, reason: "Add at least one past role or skill to your profile first." });
    expect(coverLetterEligibility({ description: "" }, { experience: [] })).toEqual({ eligible: false, reason: "Add the posting text and at least one past role or skill to your profile first." });
  });
});
