import { describe, expect, it } from "vitest";
import { buildThread, isAdmissionsThread, schoolFrom, type AdmissionsMsg } from "./admissions";

const msg = (o: Partial<AdmissionsMsg>): AdmissionsMsg => ({ from: "", to: "", subject: "", snippet: "", date: "2026-10-01T12:00:00.000Z", sent: false, bulk: false, ...o });
const mine = (o: Partial<AdmissionsMsg>) => msg({ sent: true, to: "admissions@gc.cuny.edu", ...o });
const theirs = (o: Partial<AdmissionsMsg>) => msg({ from: "Admissions <admissions@gc.cuny.edu>", ...o });

describe("schoolFrom", () => {
  it("names the school from the address", () => {
    expect(schoolFrom("Admissions <admissions@gc.cuny.edu>")).toBe("CUNY");
    expect(schoolFrom("grad@cs.nyu.edu")).toBe("NYU");
    expect(schoolFrom("hello@designlab.com")).toBe("Designlab");
  });
});

describe("isAdmissionsThread", () => {
  it("accepts a question you sent to an admissions office about a UX program", () => {
    expect(isAdmissionsThread([mine({ subject: "Question about the MS in HCI program", snippet: "Is the application deadline in January?" })])).toBe(true);
  });
  it("rejects a recruiter thread about a job", () => {
    expect(isAdmissionsThread([msg({ from: "Recruiter <jane@acme.com>", subject: "UX Researcher role: next steps", snippet: "application" })])).toBe(false);
  });
  it("rejects a .edu thread that is not about a program", () => {
    expect(isAdmissionsThread([msg({ from: "lib@nyu.edu", subject: "Library hours", snippet: "We are open late" })])).toBe(false);
  });
  it("needs a design field for a non-.edu program provider", () => {
    expect(isAdmissionsThread([msg({ from: "x@springboard.com", subject: "Admissions: your bootcamp cohort", snippet: "Data analytics bootcamp" })])).toBe(false);
    expect(isAdmissionsThread([msg({ from: "x@springboard.com", subject: "Admissions: UX design bootcamp cohort", snippet: "" })])).toBe(true);
  });
});

describe("buildThread", () => {
  const today = "2026-11-18";
  it("says waiting after your message, and nudges after 7 days", () => {
    const t = buildThread("1", [mine({ subject: "Question about the UX program", date: "2026-11-05T12:00:00.000Z" })], today);
    expect(t.status).toBe("waiting");
    expect(t.daysSince).toBe(13);
    expect(t.nudge).toBe(true);
    expect(t.quiet).toBe(false);
  });
  it("goes quiet after 21 days", () => {
    expect(buildThread("1", [mine({ date: "2026-10-20T12:00:00.000Z" })], today).quiet).toBe(true);
  });
  it("does not nudge a fresh message", () => {
    expect(buildThread("1", [mine({ date: "2026-11-16T12:00:00.000Z" })], today).nudge).toBe(false);
  });
  it("flags a request for transcripts as your move", () => {
    const t = buildThread("1", [mine({ date: "2026-10-01T12:00:00.000Z" }), theirs({ snippet: "We are still missing your official transcripts. Deadline: January 15, 2027", date: "2026-10-03T12:00:00.000Z" })], today);
    expect(t.status).toBe("action-needed");
    expect(t.yourMove).toBe(true);
    expect(t.deadline).toBe("January 15, 2027");
    expect(t.lastFrom).toBe("them");
  });
  it("reads decisions", () => {
    expect(buildThread("1", [theirs({ snippet: "Congratulations! You have been admitted to the MS in HCI." })], today).status).toBe("admitted");
    expect(buildThread("1", [theirs({ snippet: "We regret to inform you that we are unable to offer you admission." })], today).status).toBe("denied");
    expect(buildThread("1", [theirs({ snippet: "You have been placed on the waitlist." })], today).status).toBe("waitlisted");
  });
  it("does not read 'unable to admit' as admitted", () => {
    expect(buildThread("1", [theirs({ snippet: "Congratulations to all applicants. We are unable to admit you this cycle." })], today).status).toBe("denied");
  });
  it("puts a mailing list you never wrote to under marketing", () => {
    expect(buildThread("1", [theirs({ subject: "Join our information session", snippet: "Learn more about the UX program", bulk: true })], today).status).toBe("marketing");
  });
  it("keeps a plain reply as replied", () => {
    expect(buildThread("1", [mine({ date: "2026-11-01T12:00:00.000Z" }), theirs({ snippet: "Yes, the program accepts students from any background.", date: "2026-11-02T12:00:00.000Z" })], today).status).toBe("replied");
  });
});
