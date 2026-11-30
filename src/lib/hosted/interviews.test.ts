import { describe, expect, it } from "vitest";
import { MAX_QUESTIONS, type InterviewTurn } from "@/lib/stores/types";
import { interviewEligibility, interviewProgress } from "./interviews";

const q = (text = "Q?"): InterviewTurn => ({ role: "interviewer", text });
const a = (text = "A."): InterviewTurn => ({ role: "candidate", text });

describe("interviewEligibility", () => {
  it("is eligible with posting text; a profile is not required", () => {
    expect(interviewEligibility({ description: "Design tools." })).toEqual({ eligible: true });
  });

  it("names the posting text when it is blank or missing", () => {
    expect(interviewEligibility({ description: "  \n" })).toEqual({ eligible: false, reason: "Add the posting text to this job first." });
    expect(interviewEligibility({})).toEqual({ eligible: false, reason: "Add the posting text to this job first." });
  });
});

describe("interviewProgress", () => {
  it("an empty transcript wants the first question", () => {
    expect(interviewProgress([])).toEqual({ asked: 0, awaiting: "question", feedbackDue: false });
  });

  it("after a question it wants an answer; after an answer the next question", () => {
    expect(interviewProgress([q()])).toEqual({ asked: 1, awaiting: "answer", feedbackDue: false });
    expect(interviewProgress([q(), a()])).toEqual({ asked: 1, awaiting: "question", feedbackDue: false });
  });

  it("feedback is due only once MAX_QUESTIONS questions have been answered", () => {
    const five: InterviewTurn[] = Array.from({ length: MAX_QUESTIONS - 1 }, () => [q(), a()]).flat();
    expect(interviewProgress(five).feedbackDue).toBe(false);
    const sixAsked = [...five, q()];
    expect(interviewProgress(sixAsked)).toEqual({ asked: MAX_QUESTIONS, awaiting: "answer", feedbackDue: false });
    expect(interviewProgress([...sixAsked, a()])).toEqual({ asked: MAX_QUESTIONS, awaiting: "question", feedbackDue: true });
  });
});
