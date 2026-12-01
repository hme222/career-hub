import { describe, expect, it, vi } from "vitest";
import { baseFromScript, buildOverride, buildRoleJson, splitTopLevel } from "./resume-role";

vi.mock("server-only", () => ({}));

const SCRIPT = `BASE = {
    'headline': 'X',
    'skills_research': 'user research (qualitative and quantitative), interviews, accessibility (WCAG 2.2 AA, VoiceOver), it\\'s fine',
    'skills_tools': 'Figma, FigJam, Epic (instructor and end-user workflows), React',
    'order': ['experience', 'study', 'projects', 'military', 'education'],
}

ROLES = {
    'x': {'override': {'skills_tools': 'Storybook, Figma'}},
}
`;

describe("splitTopLevel", () => {
  it("splits on commas outside parentheses", () => {
    expect(splitTopLevel("a (b, c), d, e")).toEqual(["a (b, c)", "d", "e"]);
  });
});

describe("baseFromScript", () => {
  it("reads order and the two skill lists from BASE only", () => {
    const b = baseFromScript(SCRIPT)!;
    expect(b.order).toEqual(["experience", "study", "projects", "military", "education"]);
    expect(b.research).toEqual(["user research (qualitative and quantitative)", "interviews", "accessibility (WCAG 2.2 AA, VoiceOver)", "it's fine"]);
    expect(b.tools).toEqual(["Figma", "FigJam", "Epic (instructor and end-user workflows)", "React"]);
  });
  it("returns null when BASE is not found", () => {
    expect(baseFromScript("print('hi')")).toBeNull();
  });
});

describe("buildOverride", () => {
  const base = baseFromScript(SCRIPT)!;
  const profileSkills = ["Claude Code", "Figma"];

  it("accepts a permutation of BASE order", () => {
    expect(buildOverride({ order: ["projects", "experience", "study", "military", "education"] }, base, profileSkills)).toEqual({
      order: ["projects", "experience", "study", "military", "education"],
    });
  });
  it("drops an order that is not an exact permutation", () => {
    for (const order of [["projects"], ["projects", "experience", "study", "military", "education", "extra"], ["projects", "projects", "study", "military", "education"], "projects", [1, 2, 3, 4, 5]]) {
      expect(buildOverride({ order }, base, profileSkills), JSON.stringify(order)).toEqual({});
    }
  });
  it("keeps only skills already in BASE or her profile, in the model's order, in canonical spelling", () => {
    const o = buildOverride({ skills_research: ["interviews", "Quantum Physics", "USER RESEARCH (qualitative and quantitative)"], skills_tools: ["React", "Claude Code", "Photoshop", "react"] }, base, profileSkills);
    expect(o.skills_research).toBe("interviews, user research (qualitative and quantitative)");
    expect(o.skills_tools).toBe("React, Claude Code");
  });
  it("omits a skills field when nothing valid is left", () => {
    expect(buildOverride({ skills_tools: ["Photoshop"] }, base, profileSkills)).toEqual({});
  });
  it("never lets headline, summary or any other key through", () => {
    const o = buildOverride({ headline: "CEO", summary: "I invented a thing", grove: "x", order: base.order }, base, profileSkills) as Record<string, unknown>;
    expect(Object.keys(o).sort()).toEqual(["order"]);
  });
  it("returns an empty override for null, non-objects or no base", () => {
    expect(buildOverride(null, base, [])).toEqual({});
    expect(buildOverride("x", base, [])).toEqual({});
    expect(buildOverride({ order: base.order }, null, [])).toEqual({});
  });
});

describe("buildRoleJson", () => {
  it("has the shape the script reads", () => {
    expect(buildRoleJson({ file: "A_B_Co_T_2cf24dba_Resume.docx", ref: "co", company: "Co", title: "Designer", override: { order: ["projects"] } })).toEqual({
      file: "A_B_Co_T_2cf24dba_Resume.docx",
      ref: "co",
      note: "Co, Designer",
      override: { order: ["projects"] },
    });
  });
  it("keeps the note to one short line without an em dash, and handles no company", () => {
    const r = buildRoleJson({ file: "f", ref: "r", company: "", title: "Designer\n— x", override: {} });
    expect(r.note).not.toMatch(/\n|—/);
    expect(r.note).toBe("Designer x");
    expect(buildRoleJson({ file: "f", ref: "r", company: "C", title: "T".repeat(500), override: {} }).note.length).toBeLessThanOrEqual(120);
  });
});
