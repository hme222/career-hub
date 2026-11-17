import { describe, expect, it } from "vitest";
import { docxParagraphs, parseBlocks, parsePacket } from "./packets";

const MD = `# Acme, Junior UX Researcher (job 1)

DRAFT for review.
resume: Hillary_Esposito_Acme_1_Resume.docx
posting: https://example.com/jobs/1
portfolio link for this application: www.hillaryesposito.com/r/acme
pipeline id: 7

## Verdict

**Strong fit. Apply.** The best match.

## Requirement scorecard

| What they ask for | Your evidence | Rating |
|---|---|---|
| Interviews | Six interviews | Met |
| Consent | None documented | Gap |

## Cover letter (draft, about 100 words)

Dear Acme,

I am applying.

Hillary

## Before you apply

1. Check the posting.
2. Fill in the [YOURS] line.
- A bullet
`;

describe("parseBlocks", () => {
  it("reads paragraphs, tables and lists", () => {
    const b = parseBlocks("Hello there\nworld\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n- x\n- y\n\n1. one\n2. two");
    expect(b[0]).toEqual({ kind: "p", text: "Hello there world" });
    expect(b[1]).toEqual({ kind: "table", head: ["a", "b"], rows: [["1", "2"]] });
    expect(b[2]).toEqual({ kind: "ul", items: ["x", "y"] });
    expect(b[3]).toEqual({ kind: "ol", items: ["one", "two"] });
  });
});

describe("parsePacket", () => {
  const p = parsePacket("acme-1", MD);
  it("reads the header, verdict and cover letter", () => {
    expect(p.title).toBe("Acme, Junior UX Researcher (job 1)");
    expect(p.resume).toBe("Hillary_Esposito_Acme_1_Resume.docx");
    expect(p.portfolioLink).toBe("www.hillaryesposito.com/r/acme");
    expect(p.pipelineId).toBe("7");
    expect(p.verdictLabel).toBe("Strong");
    expect(p.verdictLine).toBe("Strong fit. Apply. The best match.");
    expect(p.coverLetter).toMatch(/^Dear Acme/);
    expect(p.sections.map((s) => s.title)).toContain("Requirement scorecard");
  });
});

describe("docxParagraphs", () => {
  it("pulls plain text out of word/document.xml", () => {
    expect(docxParagraphs("<w:p><w:r><w:t>Hello &amp; welcome</w:t></w:r></w:p><w:p><w:r><w:t>Line two</w:t></w:r></w:p>")).toEqual(["Hello & welcome", "Line two"]);
  });
});
