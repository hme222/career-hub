import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { FollowUpDraft } from "@/lib/stores/types";

vi.mock("../draft-actions", () => ({ requestDraft: vi.fn(), editDraft: vi.fn(), approveDraft: vi.fn() }));

import { DraftList } from "./drafts-ui";

const draft: FollowUpDraft = { id: "11111111-1111-4111-8111-111111111111", pipelineId: 1, body: "Hi Sam, checking in.", status: "draft", createdAt: "2026-11-20T10:00:00.000Z" };
const approved: FollowUpDraft = { ...draft, id: "22222222-2222-4222-8222-222222222222", status: "approved", approvedAt: "2026-11-21T10:00:00.000Z" };
const render = (drafts: FollowUpDraft[]) => renderToStaticMarkup(createElement(DraftList, { drafts, jobId: 1 }));

describe("drafts list", () => {
  it("a draft row shows its status, Draft not sent, Edit and Approve, and no Copy", () => {
    const html = render([draft]);
    expect(html).toContain("Draft, not sent");
    expect(html).toContain(">Draft<");
    expect(html).toContain(">Edit<");
    expect(html).toContain(">Approve<");
    expect(html).not.toContain(">Copy<");
  });

  it("an approved row shows Approved, Draft not sent, Edit and Copy, and the Approve button is spent", () => {
    const html = render([approved]);
    expect(html).toContain("Draft, not sent");
    expect(html).toContain(">Edit<");
    expect(html).toContain(">Copy<");
    expect(html).not.toContain(">Approve<");
    expect(html).toMatch(/disabled=""[^>]*>Approved</);
  });

  it("Copy appears only on the approved row of a mixed list", () => {
    const html = render([draft, approved]);
    expect(html.match(/>Copy</g)).toHaveLength(1);
    expect(html.match(/Draft, not sent/g)).toHaveLength(2);
  });

  it("an empty list says so", () => {
    expect(render([])).toContain("No drafts yet.");
  });
});
