import { describe, expect, it, vi } from "vitest";
import { parsePacket } from "@/lib/packets/packets";
import { assemblePacket, splitModelOutput, suggestedLabel, validatePacketBody } from "./packet-output";

vi.mock("server-only", () => ({}));

const GOOD = `## Verdict

**Good fit. Apply.** Entry level, healthcare, remote US.

## Where a hiring manager will push back

- You have no title with "Researcher" in it. [YOURS: one sentence on the study you led and what it changed]

## Cover letter (draft)

Dear hiring team,

I work on how care work gets done. [YOURS: why this company]

Hillary

## Gaps, stated honestly

- No tool X on the resume.

## Before you apply

1. Read the posting again.
2. Fill in the YOURS notes.`;

describe("validatePacketBody", () => {
  it("accepts a well-formed packet body", () => {
    expect(validatePacketBody(GOOD, "Good")).toEqual({ ok: true, body: GOOD });
  });
  it("strips a code fence the model wrapped around it", () => {
    const r = validatePacketBody("```markdown\n" + GOOD + "\n```", "Good");
    expect(r).toEqual({ ok: true, body: GOOD });
  });
  it("rejects an em dash", () => {
    const r = validatePacketBody(GOOD.replace("Entry level,", "Entry level —"), "Good");
    expect(r.ok).toBe(false);
  });
  it("rejects placeholders other than [YOURS: ...]", () => {
    for (const bad of ["[Company]", "[insert number]", "[TODO]", "{{name}}", "<company name>", "[YOURS]"]) {
      expect(validatePacketBody(GOOD.replace("Dear hiring team", `Dear ${bad}`), "Good").ok, bad).toBe(false);
    }
  });
  it("rejects a missing or out-of-order section", () => {
    expect(validatePacketBody(GOOD.replace("## Gaps, stated honestly", "## Gaps"), "Good").ok).toBe(false);
    expect(validatePacketBody(GOOD.replace("## Before you apply", "## Next"), "Good").ok).toBe(false);
    expect(validatePacketBody("Here is your packet.\n\n" + GOOD, "Good").ok).toBe(false);
  });
  it("rejects a verdict label that is not the one the checker computed", () => {
    expect(validatePacketBody(GOOD, "Strong").ok).toBe(false);
    expect(validatePacketBody(GOOD.replace("**Good fit. Apply.**", "Good fit."), "Good").ok).toBe(false);
  });
  it("rejects an empty cover letter, a title line, and an over-long body", () => {
    expect(validatePacketBody(GOOD.replace(/Dear hiring team[\s\S]*?Hillary/, ""), "Good").ok).toBe(false);
    expect(validatePacketBody("# Title\n" + GOOD, "Good").ok).toBe(false);
    expect(validatePacketBody(GOOD + "\n" + "x".repeat(30_000), "Good").ok).toBe(false);
  });
  it("gives a plain reason", () => {
    const r = validatePacketBody(GOOD.replace("Entry level,", "Entry level —"), "Good");
    expect(r.ok === false && r.reason).toMatch(/em dash/i);
  });
});

describe("validatePacketBody: facts must come from the data sent", () => {
  const withLine = (line: string) => GOOD.replace("- No tool X on the resume.", `- ${line}`);
  const source = "Posting: 3 to 5 years, remote. Applicant: Memorial Sloan Kettering, 2020 to 2026. Score 4 of 5.";
  it("rejects any URL, even one from the data, and bare domains", () => {
    for (const bad of ["See https://evil.example/apply", "Visit www.acme.com", "Go to acme.io now", "[YOURS: x](http://evil.example)"]) {
      expect(validatePacketBody(withLine(bad), "Good", `${source} https://evil.example acme.io www.acme.com`).ok, bad).toBe(false);
    }
  });
  it("rejects emails and phone numbers", () => {
    expect(validatePacketBody(withLine("Write to me@acme.com"), "Good", source).ok).toBe(false);
    expect(validatePacketBody(withLine("Call 555-010-9999"), "Good", source).ok).toBe(false);
    expect(validatePacketBody(withLine("Call (555) 010 9999"), "Good", source).ok).toBe(false);
  });
  it("rejects numbers that are not in the data, and accepts ones that are", () => {
    expect(validatePacketBody(withLine("You cut cycle time 40%"), "Good", source).ok).toBe(false);
    expect(validatePacketBody(withLine("13+ years of Army service"), "Good", source).ok).toBe(false);
    expect(validatePacketBody(withLine("The posting asks for 3 to 5 years. You have 2020 to 2026 at Memorial Sloan Kettering. Fit 4 of 5."), "Good", source)).toMatchObject({ ok: true });
  });
  it("ignores list numbering", () => {
    expect(validatePacketBody(GOOD, "Good", "")).toMatchObject({ ok: true });
  });
  it("names the problem plainly", () => {
    const r = validatePacketBody(withLine("You cut cycle time 40%"), "Good", source);
    expect(r.ok === false && r.reason).toMatch(/number/i);
    const u = validatePacketBody(withLine("https://x.io"), "Good", source);
    expect(u.ok === false && u.reason).toMatch(/link/i);
  });
});

describe("suggestedLabel", () => {
  const a = (verdict: string, fit: number) => ({ verdict, fit: { score: fit } }) as never;
  it("maps the existing assessment to Strong, Good or Stretch", () => {
    expect(suggestedLabel(a("Apply now", 5))).toBe("Strong");
    expect(suggestedLabel(a("Apply now", 4))).toBe("Strong");
    expect(suggestedLabel(a("Apply now", 3))).toBe("Good");
    expect(suggestedLabel(a("Reach out first", 3))).toBe("Good");
    expect(suggestedLabel(a("Reach out first", 2))).toBe("Stretch");
    expect(suggestedLabel(a("Skip", 5))).toBe("Stretch");
  });
});

describe("splitModelOutput", () => {
  it("splits the packet from the resume choices json", () => {
    const r = splitModelOutput(`${GOOD}\n=== RESUME CHOICES ===\n{"order":["projects"]}`);
    expect(r.packet).toBe(GOOD);
    expect(r.choices).toEqual({ order: ["projects"] });
  });
  it("tolerates a fenced json block and returns null choices on bad json or no marker", () => {
    expect(splitModelOutput(`${GOOD}\n=== RESUME CHOICES ===\n\`\`\`json\n{"a":1}\n\`\`\``).choices).toEqual({ a: 1 });
    expect(splitModelOutput(`${GOOD}\n=== RESUME CHOICES ===\nnot json`).choices).toBeNull();
    expect(splitModelOutput(GOOD)).toEqual({ packet: GOOD, choices: null });
  });
});

describe("assemblePacket", () => {
  it("produces a file that parsePacket reads", () => {
    const md = assemblePacket({
      company: "Bask Health",
      title: "Junior UX Researcher",
      jobId: "9D0E0B899C",
      resumeFile: "Hillary_Esposito_Bask_Health_Junior_UX_Researcher_9D0E0B899C_Resume.docx",
      postingUrl: "https://apply.workable.com/bask-health-1/j/9D0E0B899C",
      portfolioLink: "www.hillaryesposito.com/r/bask-health",
      body: GOOD,
    });
    const p = parsePacket("bask-health-junior-ux-researcher-9d0e0b899c", md);
    expect(p.title).toBe("Bask Health, Junior UX Researcher (job 9D0E0B899C)");
    expect(p.resume).toBe("Hillary_Esposito_Bask_Health_Junior_UX_Researcher_9D0E0B899C_Resume.docx");
    expect(p.posting).toBe("https://apply.workable.com/bask-health-1/j/9D0E0B899C");
    expect(p.portfolioLink).toBe("www.hillaryesposito.com/r/bask-health");
    expect(p.pipelineId).toBeNull();
    expect(p.verdictLabel).toBe("Good");
    expect(p.coverLetter).toContain("Dear hiring team");
    expect(p.sections.map((s) => s.title)).toEqual(["Verdict", "Where a hiring manager will push back", "Cover letter (draft)", "Gaps, stated honestly", "Before you apply"]);
  });
  it("omits resume, posting and portfolio lines when there is none, and never adds a pipeline id", () => {
    const md = assemblePacket({ company: "", title: "Designer", jobId: "2cf24dba", resumeFile: null, postingUrl: undefined, portfolioLink: null, body: GOOD });
    expect(md).not.toMatch(/^resume:/im);
    expect(md).not.toMatch(/^posting:/im);
    expect(md).not.toMatch(/^portfolio link/im);
    expect(md).not.toMatch(/pipeline id/i);
    expect(parsePacket("x", md).title).toBe("Designer (job 2cf24dba)");
  });
});
