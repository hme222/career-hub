import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { FollowUpDraft } from "@/lib/stores/types";

vi.mock("../draft-actions", () => ({ requestDraft: vi.fn(), editDraft: vi.fn(), approveDraft: vi.fn() }));

import { DraftList, RequestDraftForm } from "./drafts-ui";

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

describe("draft request form tone", () => {
  const html = () => renderToStaticMarkup(createElement(RequestDraftForm, { jobId: 1, eligible: true }));

  it("has a Tone group with Friendly checked by default, Firm and Final check-in", () => {
    const out = html();
    expect(out).toMatch(/<fieldset[^>]*>[\s\S]*<legend[^>]*>Tone<\/legend>/);
    expect(out.match(/type="radio"/g)).toHaveLength(3);
    expect(out.match(/name="tone"/g)).toHaveLength(3);
    const radio = (v: string) => out.match(new RegExp(`<input[^>]*value="${v}"[^>]*>`))![0];
    expect(radio("friendly")).toContain('checked=""');
    expect(radio("firm")).not.toContain("checked");
    expect(radio("final")).not.toContain("checked");
    for (const label of ["Friendly", "Firm", "Final check-in"]) expect(out).toContain(`>${label}</label>`);
  });

  it("each radio has its own label, and Final check-in is described by its hint", () => {
    const out = html();
    for (const v of ["friendly", "firm", "final"]) {
      const id = out.match(new RegExp(`<input[^>]*id="([^"]+)"[^>]*value="${v}"`))?.[1];
      expect(id).toBeTruthy();
      expect(out).toContain(`for="${id}"`);
    }
    const hintId = out.match(/<p id="([^"]+)"[^>]*>A last polite note before you move on\.<\/p>/)?.[1];
    expect(hintId).toBeTruthy();
    expect(out).toMatch(new RegExp(`<input[^>]*value="final"[^>]*aria-describedby="${hintId}"|<input[^>]*aria-describedby="${hintId}"[^>]*value="final"`));
  });

  it("the client file imports no SDK and no model module", () => {
    const src = readFileSync(new URL("./drafts-ui.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/^"use client";/);
    expect(src).not.toMatch(/@anthropic-ai|lib\/ai\//);
  });
});
