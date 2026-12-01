import { describe, expect, it } from "vitest";
import { summarizePosting } from "./posting-summary";

const role = "You will lead design research and ideation for web and mobile products with a small team.";

describe("summarizePosting", () => {
  it("never uses an equal-opportunity statement as the summary", () => {
    const text = `About the role. All qualified applicants will receive consideration for employment without regard to race, color, religion or veteran status. ${role} We ship weekly and test with real users every sprint.`;
    const s = summarizePosting(text).summary ?? "";
    expect(s).toContain("You will lead design research");
    expect(s).not.toMatch(/qualified applicants|veteran status/i);
  });

  it("never uses a data-privacy notice as the summary", () => {
    const text = `Overview: Personal Information about you will be stored in the United States under this privacy notice. Your rights as a data subject depend on your jurisdiction. ${role}`;
    const s = summarizePosting(text).summary ?? "";
    expect(s).toContain("You will lead design research");
    expect(s).not.toMatch(/personal information|data subject/i);
  });

  it("returns no summary rather than boilerplate when nothing else qualifies", () => {
    const text = "Job description: We are an equal opportunity employer and all qualified applicants will receive consideration. Reasonable accommodation is available on request for any stage of the process.";
    expect(summarizePosting(text).summary).toBeUndefined();
  });

  it("keeps a plain role sentence word for word", () => {
    expect(summarizePosting(`About the role: ${role} You will report to the design lead and join a team of five.`).summary).toContain(role);
  });
});
