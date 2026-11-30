import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { CoverLetter } from "@/lib/stores/types";

vi.mock("../draft-actions", () => ({ requestDraft: vi.fn(), editDraft: vi.fn(), approveDraft: vi.fn() }));
vi.mock("../cover-letter-actions", () => ({ requestCoverLetter: vi.fn(), editCoverLetter: vi.fn(), approveCoverLetter: vi.fn() }));

import { CoverLetterList, RequestCoverLetterForm } from "./cover-letters-ui";

const letter: CoverLetter = { id: "11111111-1111-4111-8111-111111111111", pipelineId: 1, body: "Dear hiring team,", status: "draft", createdAt: "2026-11-20T10:00:00.000Z" };
const approved: CoverLetter = { ...letter, id: "22222222-2222-4222-8222-222222222222", status: "approved", approvedAt: "2026-11-21T10:00:00.000Z" };
const render = (letters: CoverLetter[]) => renderToStaticMarkup(createElement(CoverLetterList, { letters, jobId: 1 }));

describe("cover letters list", () => {
  it("a draft letter shows Draft, not sent, Edit and Approve, and no Copy", () => {
    const html = render([letter]);
    expect(html).toContain("Draft, not sent");
    expect(html).toContain(">Edit<");
    expect(html).toContain(">Approve<");
    expect(html).not.toContain(">Copy<");
    expect(html).toContain('name="letterId"');
    expect(html).not.toContain('name="draftId"');
  });

  it("Copy appears only on the approved letter of a mixed list, and every letter says Draft, not sent", () => {
    const html = render([letter, approved]);
    expect(html.match(/>Copy</g)).toHaveLength(1);
    expect(html.match(/Draft, not sent/g)).toHaveLength(2);
    expect(html).toMatch(/disabled=""[^>]*>Approved</);
  });

  it("an empty list says so", () => {
    expect(render([])).toContain("No cover letters yet.");
  });

  it("the request form names what Claude sees and says nothing is sent", () => {
    const html = renderToStaticMarkup(createElement(RequestCoverLetterForm, { jobId: 1, eligible: true }));
    expect(html).toContain("Write a cover letter draft");
    expect(html).toMatch(/Nothing is sent/);
    expect(html).not.toMatch(/email address|phone/i);
    expect(html).not.toMatch(/disabled=""[^>]*>Write a cover letter draft</);
  });

  it("when not eligible the button is disabled and the reason is shown", () => {
    const reason = "Add the posting text to this job first.";
    const html = renderToStaticMarkup(createElement(RequestCoverLetterForm, { jobId: 1, eligible: false, reason }));
    expect(html).toContain(reason);
    expect(html).toMatch(/disabled=""[^>]*>Write a cover letter draft</);
  });
});
