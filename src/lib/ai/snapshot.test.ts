import { describe, expect, it } from "vitest";
import type { MailItem } from "@/lib/dashboard/gmail";
import type { Scored } from "@/lib/discovery/score";
import type { PipelineRecord } from "@/lib/jobs/types";
import { buildSnapshot } from "./snapshot";

const job = {
  id: 1,
  title: "Senior Product Designer",
  company: "Acme",
  employerDomain: "acme.com",
  postingUrl: "https://secret-link.example.com/job/1",
  description: "SECRET DESCRIPTION text from a posting",
  source: "manual",
  stage: "applied",
  contactName: "Jane Recruiter",
  contactRelationship: "friend",
  referralStatus: "referred",
  appliedOn: "2026-11-03",
  nextFollowUp: "2026-11-13",
  notes: "SECRET NOTE: salary was discussed",
  jobKey: "acme_x",
  createdAt: "",
  updatedAt: "",
} as PipelineRecord;

const mail = [
  { id: "m1", from: "Jane <jane@acme.com>", company: "Acme", subject: "Thank you for applying", snippet: "SECRET SNIPPET body text", date: "2026-11-04T10:00:00Z", status: "applied" },
  { id: "m2", from: "x", company: "News", subject: "Weekly newsletter", snippet: "", date: "2026-11-04T10:00:00Z", status: "noise" },
] as MailItem[];

const scored = {
  title: "UX Researcher",
  company: "Bask",
  family: "UX Researcher",
  score: 3,
  fit: 4,
  fitBasis: "posting",
  fitReasons: ["Fit one"],
  next: "Reach out first",
  reasons: ["Reason one", "Reason two", "Reason three", "Reason four"],
  source: "UX Jobs Weekly",
  emailDate: "2026-11-16T00:00:00Z",
  url: "https://secret-listing.example.com/x",
  location: "SECRET LOCATION",
} as unknown as Scored;

describe("buildSnapshot", () => {
  const snap = buildSnapshot({
    today: "2026-11-17",
    pipeline: [job],
    mail,
    ranked: { best: [scored], interim: [], fallback: true },
    portfolio: null,
    linkedInStat: null,
    linkedInApps: null,
    missingProfileFields: ["postalCode (private)"],
    packets: [{ title: "Bask, Junior UX Researcher", verdictLabel: "Strong" }],
  });
  const text = JSON.stringify(snap);

  it("keeps what answers a question about the search", () => {
    expect(text).toContain("Senior Product Designer");
    expect(text).toContain("Thank you for applying");
    expect(text).toContain("UX Researcher");
    expect(text).toContain("postalCode (private)");
  });

  it("never carries notes, links, descriptions, contacts, email bodies or follow-up dates", () => {
    for (const secret of ["SECRET", "secret-link", "Jane", "jane@acme.com", "acme.com", "friend", "2026-11-13", "SECRET SNIPPET"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("drops newsletters and caps the reasons per match", () => {
    expect(text).not.toContain("Weekly newsletter");
    expect(text).not.toContain("Reason four");
  });

  it("only says whether there was a referral, not who", () => {
    expect(text).toContain('"hadReferral":true');
  });
});
