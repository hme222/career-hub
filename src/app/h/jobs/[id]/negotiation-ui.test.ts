import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { MAX_NEGOTIATION_BASE_CHARS, MAX_NEGOTIATION_GOALS_CHARS, MAX_NEGOTIATION_OTHER_CHARS, NEGOTIATION_INPUTS_MISSING } from "@/lib/hosted/negotiation";

vi.mock("../negotiation-actions", () => ({ requestNegotiationAdvice: vi.fn() }));

import { NegotiationAdvice, NegotiationHelp } from "./negotiation-ui";

describe("negotiation help section", () => {
  it("has the three fields with caps and character counts, and what Claude sees", () => {
    const html = renderToStaticMarkup(createElement(NegotiationHelp, { jobId: 1 }));
    for (const [name, max] of [["base", MAX_NEGOTIATION_BASE_CHARS], ["other", MAX_NEGOTIATION_OTHER_CHARS], ["goals", MAX_NEGOTIATION_GOALS_CHARS]] as const) {
      expect(html).toContain(`name="${name}"`);
      expect(html).toContain(`maxLength="${max}"`);
      expect(html).toContain(`0 of ${max} characters`);
    }
    expect(html).toContain('name="id"');
    expect(html).toMatch(/title and company/);
    expect(html).toMatch(/not your profile/i);
    expect(html).toContain("Nothing is sent to the employer or anyone else.");
    expect(html).not.toContain("Nothing is sent anywhere");
    expect(html).toContain("It is told not to make up pay figures");
    expect(html).not.toMatch(/It will not make up/);
  });

  it("with every field empty, the button is disabled and the reason is shown", () => {
    const html = renderToStaticMarkup(createElement(NegotiationHelp, { jobId: 1 }));
    expect(html).toContain(NEGOTIATION_INPUTS_MISSING);
    expect(html).toMatch(/disabled=""[^>]*>Get negotiation help</);
  });

  it("shows advice read-only with a Copy button and says it is not saved", () => {
    const html = renderToStaticMarkup(createElement(NegotiationAdvice, { advice: "Ask about PTO <b>now</b>." }));
    expect(html).toContain("Ask about PTO &lt;b&gt;now&lt;/b&gt;.");
    expect(html).not.toContain("<textarea");
    expect(html).toContain(">Copy<");
    expect(html).toMatch(/not saved/i);
    expect(html).toMatch(/class="[^"]*break-words[^"]*">Ask about PTO/);
  });

  it("the client file imports no SDK and no model module", () => {
    const src = readFileSync(new URL("./negotiation-ui.tsx", import.meta.url), "utf8");
    expect(src).toMatch(/^"use client";/);
    expect(src).not.toMatch(/@anthropic-ai|lib\/ai\//);
  });
});
