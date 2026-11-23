import { describe, expect, it } from "vitest";
import { isoFromLinkedIn, mergeApplied, parseApplications, summarize } from "./linkedin-applications";

const CSV = `Application Date,Contact Email,Contact Phone Number,Company Name,Job Title,Job Url,Resume Name,Question And Answers
"8/16/17, 7:18 PM",a@b.com,555,COTA,Ops Manager,http://x,resume.docx,
"3/30/26, 3:17 PM",a@b.com,555,Beehive,Founding Product Designer,http://y,resume.pdf,"Phone: 555 | Salary: 1"
"bad",a@b.com,555,Nope,Nope,http://z,r,
`;

describe("isoFromLinkedIn", () => {
  it("reads LinkedIn's month/day/two-digit-year dates", () => {
    expect(isoFromLinkedIn("8/16/17, 7:18 PM")).toBe("2017-08-16");
    expect(isoFromLinkedIn("3/30/26, 3:17 PM")).toBe("2026-03-30");
    expect(isoFromLinkedIn("not a date")).toBeNull();
  });
});

describe("parseApplications", () => {
  it("keeps only date, company and title", () => {
    const apps = parseApplications(CSV);
    expect(apps).toEqual([
      { date: "2017-08-16", company: "COTA", title: "Ops Manager" },
      { date: "2026-03-30", company: "Beehive", title: "Founding Product Designer" },
    ]);
    expect(JSON.stringify(apps)).not.toMatch(/a@b\.com|555|Salary/);
  });
  it("rejects the wrong file", () => {
    expect(() => parseApplications("Name,Value\nx,y")).toThrow(/Job Applications/);
  });
});

describe("summarize", () => {
  it("counts this year, the last 90 days and the last 12 months", () => {
    const s = summarize([
      { date: "2026-03-30", company: "A", title: "t" },
      { date: "2026-11-01", company: "B", title: "t" },
      { date: "2017-08-16", company: "C", title: "t" },
    ], "2026-11-16");
    expect(s.total).toBe(3);
    expect(s.thisYear).toBe(2);
    expect(s.last90).toBe(1);
    expect(s.months).toHaveLength(12);
    expect(s.months.at(-1)).toEqual({ month: "2026-11", count: 1 });
    expect(s.lastApplied).toBe("2026-11-01");
  });
});

describe("mergeApplied", () => {
  const li = [{ date: "2026-07-10", company: "Acme Health", title: "UX Designer" }];
  it("adds pipeline applications that LinkedIn's export does not have", () => {
    const merged = mergeApplied(li, [{ appliedOn: "2026-11-18", company: "Bask Health", title: "Junior UX Researcher" }]);
    expect(merged.map((a) => a.date)).toEqual(["2026-07-10", "2026-11-18"]);
  });
  it("counts an application in both places once, and skips jobs not applied to", () => {
    const merged = mergeApplied(li, [
      { appliedOn: "2026-07-10", company: "ACME health", title: "UX Designer" },
      { company: "Saved Co", title: "Saved role" },
    ]);
    expect(merged).toHaveLength(1);
  });
});
