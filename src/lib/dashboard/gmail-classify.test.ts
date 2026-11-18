import { describe, expect, it } from "vitest";
import { classify, keepMail, linkedInStatFromSubject, mercorKind } from "./gmail";

describe("classify", () => {
  it("catches a Workday rejection cut off mid-sentence", () => {
    expect(classify("Update on your Application Thank you for applying. We have reviewed your skills; however, you were not ", "RTX <globalhr@myworkday.com>")).toBe("rejected");
  });
  it("catches a polite Accenture-style rejection", () => {
    expect(classify("Update on Your Accenture Application Thank you for your interest. We have carefully considered your application against our hiring needs", "Accenture <accenture@myworkday.com>")).toBe("rejected");
  });
  it("keeps real application receipts as applied", () => {
    expect(classify("Thank you for applying to Anthropic", "no-reply@us.greenhouse-mail.io")).toBe("applied");
    expect(classify("Thank you for Applying to Amazon!", "noreply@mail.amazon.jobs")).toBe("applied");
  });
  it("treats an interview request as interview", () => {
    expect(classify("Next steps: schedule a call", "recruiter@acme.com")).toBe("interview");
  });
  it("hides newsletters and event mail that mention interviews or offers", () => {
    expect(classify("The FDE Interview Loop, Explained", "Cloud Girl <x@substack.com>")).toBe("noise");
    expect(classify("The Art of the Ask: Navigating Your Job Offer", "Eventbrite <noreply@reminder.eventbrite.com>")).toBe("noise");
  });
  it("ignores a Google Calendar reminder for a webinar with Interview in its name, but not a recruiter's invitation", () => {
    expect(classify("Notification: Navigating the Hiring Manager Interview @ Wed Nov 18, 2026 1pm - 2pm (EST)", "Hillary (Google Calendar) <calendar-notification@google.com>")).toBe("noise");
    expect(classify("Invitation: Interview with Acme @ Thu Nov 19, 2026 2pm", "Jane Recruiter (Google Calendar) <calendar-notification@google.com>")).toBe("interview");
  });
  it("does not treat mail from the owner's own part-time employer as a to-do", () => {
    expect(classify("Next steps on your new opportunity at Mercor", "Mercor <team@mercor.com>")).toBe("other");
  });
  it("catches the EY rejection, whose snippet stops at 'We've carefully'", () => {
    expect(classify("THANK YOU: We appreciate your interest in EY - 1747021 Hello Hillary, Thank you for your recent application for Product Designer. We've carefully", "EY Talent Acquisition <x@ey.com>")).toBe("rejected");
  });
});

describe("keepMail", () => {
  it("keeps deleted rejections and confirmations, drops other deleted mail", () => {
    expect(keepMail({ deleted: true, status: "rejected" })).toBe(true);
    expect(keepMail({ deleted: true, status: "applied" })).toBe(true);
    expect(keepMail({ deleted: true, status: "interview" })).toBe(false);
    expect(keepMail({ deleted: true, status: "other" })).toBe(false);
    expect(keepMail({ deleted: false, status: "interview" })).toBe(true);
  });
});

describe("mercorKind", () => {
  it("sorts Mercor mail by what it is", () => {
    expect(mercorKind("Payout Notification from Mercor")).toBe("payout");
    expect(mercorKind("Odin is temporarily paused: what to do next")).toBe("paused");
    expect(mercorKind("A $600 bonus for your next 3 Odin tasks")).toBe("promo");
    expect(mercorKind("Action Requested: Refer 5 friends to Odin, earn up to $1,600!")).toBe("promo");
    expect(mercorKind("Next steps for your Odin - Writer role")).toBe("work");
  });
});

describe("linkedInStatFromSubject", () => {
  it("reads the number out of LinkedIn's weekly analytics subject", () => {
    expect(linkedInStatFromSubject("Hillary, your posts got 756 impressions last week")).toEqual({ label: "impressions", value: 756 });
    expect(linkedInStatFromSubject("You appeared in 12 searches")).toBeNull();
    expect(linkedInStatFromSubject("Hillary, reactivate your Premium trial")).toBeNull();
  });
});
