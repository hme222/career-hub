import { describe, expect, it } from "vitest";
import { fitFor, readYears, yearsAsked, yearsPhrase } from "./fit";
import { postingApi } from "./postings";

const L = { title: "Product Designer", company: "Acme", family: "Digital Product Designer" as const };

describe("readYears", () => {
  it("says whether the posting asked for that many or more", () => {
    expect(readYears("5+ years of product design experience")).toEqual({ years: 5, orMore: true });
    expect(readYears("We want [3+] years designing digital products.")).toEqual({ years: 3, orMore: true });
    expect(readYears("7 years or more of UX research")).toEqual({ years: 7, orMore: true });
    expect(readYears("6 years of product design experience")).toEqual({ years: 6, orMore: false });
    expect(readYears("Requires 0–2 years of relevant UX research experience.")).toEqual({ years: 2, orMore: false });
    expect(readYears("Founded 12 years ago.")).toBeNull();
  });
  it("phrases it with + only when the posting did", () => {
    expect(yearsPhrase(6, true)).toBe("6+ years");
    expect(yearsPhrase(6, false)).toBe("6 years");
  });
});

describe("yearsAsked", () => {
  it("finds the years figure near design words, including [3+] in brackets", () => {
    expect(yearsAsked("We want [3+] years designing digital products.")).toBe(3);
    expect(yearsAsked("Requires 0–2 years of relevant UX research experience.")).toBe(2);
    expect(yearsAsked("Founded 12 years ago. Great snacks.")).toBeNull();
  });
});

describe("fitFor", () => {
  it("reads the title alone when there is no posting, and says so", () => {
    const f = fitFor({ ...L, title: "Junior UX Researcher", company: "Bask Health" }, null);
    expect(f.basis).toBe("title");
    expect(f.reasons.join(" ")).toMatch(/title only/);
    expect(f.score).toBeGreaterThanOrEqual(4);
  });

  it("scores a posting that asks for years you do not have, and native mobile, low", () => {
    const f = fitFor(
      { ...L, title: "Senior Product Designer" },
      "5+ years of product design experience. Native iOS and Android design with Swift knowledge. Motion design in After Effects.",
    );
    expect(f.basis).toBe("posting");
    expect(f.score).toBeLessThanOrEqual(2);
  });

  it("scores an entry-level healthcare posting that matches her tools high", () => {
    const f = fitFor(
      { ...L, title: "Junior UX Researcher", company: "Bask Health" },
      "0 to 2 years of UX research. Usability testing, user interviews, Figma prototypes, accessibility. Patient and clinical workflows in a telehealth platform serving providers.",
    );
    expect(f.score).toBeGreaterThanOrEqual(4);
    expect(f.reasons.join(" ")).toMatch(/healthcare/);
  });

  it("stays between 1 and 5", () => {
    expect(fitFor({ ...L, title: "Lead Design Manager" }, "10+ years of design. Swift. Rive. Illustration.").score).toBe(1);
  });
});

describe("postingApi", () => {
  it("maps known boards to fixed public API addresses", () => {
    expect(postingApi("https://job-boards.greenhouse.io/reddit/jobs/8201913")?.api).toBe("https://boards-api.greenhouse.io/v1/boards/reddit/jobs/8201913");
    expect(postingApi("https://apply.workable.com/bask-health-1/j/9D0E0B899C")?.api).toBe("https://apply.workable.com/api/v2/accounts/bask-health-1/jobs/9D0E0B899C");
    expect(postingApi("https://jobs.ashbyhq.com/pureapp/59b9a744-4d24-4cbf-97e1-08a548d08d78")?.api).toBe("https://api.ashbyhq.com/posting-api/job-board/pureapp");
  });
  it("refuses links that could point the fetch somewhere else", () => {
    expect(postingApi("https://evil.example.com/redirect?u=https://job-boards.greenhouse.io/x/jobs/12345")).toBeNull();
    expect(postingApi("https://job-boards.greenhouse.io/../../etc/jobs/12345")).toBeNull();
    expect(postingApi("http://jobs.lever.co/acme/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")).toBeNull();
  });
});
