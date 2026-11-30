import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TailorSuggestions } from "./tailor-ui";

describe("tailor your resume section", () => {
  it("lists posting/yours pairs and gaps as plain text, with the honesty line and no AI wording", () => {
    const html = renderToStaticMarkup(
      createElement(TailorSuggestions, {
        tailoring: {
          addWording: [{ posting: "service design", yours: "Service <b>Blueprints</b>" }],
          gaps: ['The posting mentions "kubernetes", which is not in your profile.'],
          notes: [],
        },
      }),
    );
    expect(html).toContain("Posting says");
    expect(html).toContain("You wrote");
    expect(html).toContain("service design");
    expect(html).toContain("Service &lt;b&gt;Blueprints&lt;/b&gt;");
    expect(html).toContain("kubernetes");
    expect(html).toMatch(/saved posting and your profile/);
    expect(html).toMatch(/only add experience you truly have/i);
    expect(html).not.toMatch(/\bAI\b|Claude/);
  });

  it("shows notes, such as missing posting text, when there is nothing to pair", () => {
    const html = renderToStaticMarkup(
      createElement(TailorSuggestions, { tailoring: { addWording: [], gaps: [], notes: ["The posting text is missing."] } }),
    );
    expect(html).toContain("The posting text is missing.");
    expect(html).not.toContain("Posting says");
  });
});
