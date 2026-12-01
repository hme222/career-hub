import { describe, expect, it, vi } from "vitest";
import { atsJobId, jobIdFor, packetSlug, refFor, resumeFileName } from "./ids";

vi.mock("server-only", () => ({}));

describe("atsJobId", () => {
  it("reads common ATS job ids from the url", () => {
    expect(atsJobId("https://apply.workable.com/bask-health-1/j/9D0E0B899C")).toBe("9D0E0B899C");
    expect(atsJobId("https://boards.greenhouse.io/acme/jobs/4567890123")).toBe("4567890123");
    expect(atsJobId("https://careers.acme.com/open?gh_jid=8189157")).toBe("8189157");
    expect(atsJobId("https://jobs.ashbyhq.com/openai/2a931dd1-1111-4222-8333-444455556666")).toBe("2a931dd1");
    expect(atsJobId("https://jobs.lever.co/acme/ABCDEF12-1111-4222-8333-444455556666/apply")).toBe("ABCDEF12");
  });
  it("returns null when the url has no id, or is not a url", () => {
    expect(atsJobId("https://acme.com/careers")).toBeNull();
    expect(atsJobId(undefined)).toBeNull();
    expect(atsJobId("not a url")).toBeNull();
  });
  it("never returns characters outside letters and digits", () => {
    expect(atsJobId("https://x.com/jobs/12345..%2F..%2Fetc")).toBeNull();
    expect(atsJobId("https://x.com/?gh_jid=12345;rm")).toBeNull();
  });
});

describe("jobIdFor", () => {
  it("uses the ATS id when there is one", () => {
    expect(jobIdFor("https://apply.workable.com/a/j/9D0E0B899C", "text")).toBe("9D0E0B899C");
  });
  it("falls back to the first 8 hex of sha256 of the text, and is stable", () => {
    const a = jobIdFor(undefined, "hello");
    expect(a).toBe("2cf24dba");
    expect(jobIdFor(undefined, "hello")).toBe(a);
    expect(jobIdFor("https://acme.com/careers", "hello")).toBe(a);
    expect(jobIdFor(undefined, "hello!")).not.toBe(a);
  });
  it("gives the same id for the same text after a form round trip turned line feeds into CRLF", () => {
    expect(jobIdFor(undefined, "line one\r\nline two\r\n")).toBe(jobIdFor(undefined, "line one\nline two\n"));
    expect(jobIdFor(undefined, "a\rb")).toBe(jobIdFor(undefined, "a\nb"));
  });
});

describe("packetSlug", () => {
  it("is lowercase company-title-id and only [a-z0-9-]", () => {
    expect(packetSlug("Bask Health", "Junior UX Researcher", "9D0E0B899C")).toBe("bask-health-junior-ux-researcher-9d0e0b899c");
    expect(packetSlug("A/B & Co.", "Sr. Designer (Remote)", "2cf24dba")).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
  it("copes with a missing company or odd characters and keeps it short", () => {
    expect(packetSlug("", "Designer", "2cf24dba")).toBe("designer-2cf24dba");
    expect(packetSlug("../../etc", "passwd", "2cf24dba")).toBe("etc-passwd-2cf24dba");
    expect(packetSlug("x".repeat(200), "y".repeat(200), "2cf24dba").length).toBeLessThanOrEqual(80);
    expect(packetSlug("!!!", "???", "2cf24dba")).toBe("job-2cf24dba");
  });
});

describe("resumeFileName", () => {
  it("ends with _<job id>_Resume.docx and uses only [A-Za-z0-9_.-]", () => {
    const f = resumeFileName("Hillary", "Esposito", "Bask Health", "Junior UX Researcher", "9D0E0B899C");
    expect(f).toBe("Hillary_Esposito_Bask_Health_Junior_UX_Researcher_9D0E0B899C_Resume.docx");
    expect(resumeFileName("H", "E", "A/B & Co.", "Sr. Designer (Remote)", "2cf24dba")).toMatch(/^[A-Za-z0-9_.-]+_2cf24dba_Resume\.docx$/);
    expect(resumeFileName("H", "E", "../x", "..\\y", "2cf24dba")).not.toMatch(/\.\.|\/|\\/);
  });
});

describe("refFor", () => {
  it("is a lowercase slug of at most 30 characters that starts with a letter or digit", () => {
    expect(refFor("Bask Health")).toBe("bask-health");
    expect(refFor("x".repeat(80))).toMatch(/^[a-z0-9][a-z0-9-]{0,29}$/);
    expect(refFor("-- ??")).toBe("job");
  });
});
