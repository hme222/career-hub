import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MAX_ANSWER_CHARS, MAX_QUESTIONS, type Interview } from "@/lib/stores/types";

vi.mock("../interview-actions", () => ({ startInterview: vi.fn(), answerInterview: vi.fn() }));

import { PracticeInterview } from "./interview-ui";

const open: Interview = {
  id: "11111111-1111-4111-8111-111111111111",
  pipelineId: 1,
  transcript: [
    { role: "interviewer", text: "Why this role?" },
    { role: "candidate", text: "I like the users." },
    { role: "interviewer", text: "Tell me about a hard project." },
  ],
  done: false,
  createdAt: "2026-11-20T10:00:00.000Z",
};
const finished: Interview = { ...open, id: "22222222-2222-4222-8222-222222222222", transcript: [...open.transcript, { role: "candidate", text: "The intake form." }], done: true, feedback: "Your second answer named a real result." };
const render = (props: Partial<Parameters<typeof PracticeInterview>[0]>) =>
  renderToStaticMarkup(createElement(PracticeInterview, { jobId: 1, eligible: true, interviews: [], ...props }));

describe("practice interview section", () => {
  it("with no interviews: a start button, what Claude sees, and that nothing is sent", () => {
    const html = render({});
    expect(html).toContain("Start a practice interview");
    expect(html).toContain("Nothing is sent to the employer or anyone else.");
    expect(html).not.toContain("Nothing is sent anywhere");
    expect(html).toContain(String(MAX_QUESTIONS));
    expect(html).not.toMatch(/disabled=""[^>]*>Start a practice interview</);
    expect(html).toContain("No practice interviews yet.");
  });

  it("not eligible: the start button is disabled and the reason is shown", () => {
    const reason = "Add the posting text to this job first.";
    const html = render({ eligible: false, reason });
    expect(html).toContain(reason);
    expect(html).toMatch(/disabled=""[^>]*>Start a practice interview</);
  });

  it("an open interview shows the transcript with text labels, the progress, and an answer box with a character count", () => {
    const html = render({ interviews: [open] });
    expect(html).toContain("Interviewer");
    expect(html).toContain("You");
    expect(html).toContain("Why this role?");
    expect(html).toContain("I like the users.");
    expect(html).toContain(`Question 2 of ${MAX_QUESTIONS}`);
    expect(html).toContain('name="answer"');
    expect(html).toContain(`maxLength="${MAX_ANSWER_CHARS}"`);
    expect(html).toContain(`0 of ${MAX_ANSWER_CHARS} characters`);
    expect(html).toContain('name="interviewId"');
    expect(html).toContain(open.id);
    // While one is open, no second interview can be started.
    expect(html).not.toContain("Start a practice interview");
  });

  it("a finished interview shows its feedback and is listed among past interviews", () => {
    const html = render({ interviews: [finished] });
    expect(html).toContain("Your second answer named a real result.");
    expect(html).toContain("Feedback");
    expect(html).toContain("Past interviews");
    expect(html).not.toContain('name="answer"');
    expect(html).toContain("Start a practice interview");
  });
});
