import { describe, expect, it } from "vitest";
import { classify, keepMail, linkedInStatFromSubject } from "./gmail";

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
  it("treats an acceptance into a degree program as admissions mail, from any sender", () => {
    expect(classify("Accepted into Bentley MS in Human Factors - Next steps before January 19th", "Bentley Graduate School <gradprograms@bentley.edu>")).toBe("other");
    expect(classify("You have been admitted to the Master's in Interaction Design", "Registrar <registrar@school.edu>")).toBe("other");
  });
  it("still treats a job offer as an offer", () => {
    expect(classify("We are pleased to offer you the Product Designer role. Your offer letter is attached.", "Jane <jane@acme.com>")).toBe("offer");
    expect(classify("You've been accepted to interview with Acme. Next steps: schedule a call", "recruiter@acme.com")).toBe("interview");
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
  it("treats an automatic reply or out-of-office as noise, not an interview", () => {
    expect(classify("Automatic reply: [EXTERNAL] 20-minute research interview: prior authorization", "Pat <pat@aetna.com>")).toBe("noise");
    expect(classify("Out of Office: Re: Interview availability", "Pat <pat@acme.com>")).toBe("noise");
    expect(classify("Auto-Reply: Next steps", "Pat <pat@acme.com>")).toBe("noise");
  });
  it("leaves grad-school admissions mail to the Graduate programs card", () => {
    expect(classify("Your interview begins in 2 hours Hi Hillary, We are looking forward to speaking with you", "Bentley Graduate Admissions <applygrad@bentley.edu>")).toBe("other");
    expect(classify("Your BusinessCAS application was received Congratulations! We received your BusinessCAS application.", "support@businesscas.myliaison.com")).toBe("other");
  });
  it("still treats a university hiring interview as an interview", () => {
    expect(classify("Interview for UX Designer: please share your availability", "Pat Lee <pat.lee@nyu.edu>")).toBe("interview");
  });
  it("treats webinar recordings and mailing lists as noise", () => {
    expect(classify("Recording available: How to Win the First Five Minutes of Your Interview Watch the replay", "Maven <maven@list.maven.com>")).toBe("noise");
  });
  it("treats a bounced email as noise", () => {
    expect(classify("Undeliverable: 20-minute research interview Delivery has failed to these recipients", "postmaster@tenethealth.com")).toBe("noise");
    expect(classify("Delivery Status Notification (Failure) Interview follow-up", "Mail Delivery Subsystem <mailer-daemon@googlemail.com>")).toBe("noise");
  });
  it("counts a thanks-for-applying note that only mentions next steps as applied", () => {
    expect(classify("Thanks for your interest in Accenture! Hi Hillary, Thanks for applying for the role of Designer. Our team will review your application and keep you updated about next steps", "Accenture <accenture@myworkday.com>")).toBe("applied");
  });
  it("keeps a thanks-for-applying note that asks for an interview as an interview", () => {
    expect(classify("Thank you for applying: we'd like to schedule a phone screen", "Ana <ana@acme.com>")).toBe("interview");
    expect(classify("Thanks for applying! Can we set up an interview this week?", "Ana <ana@acme.com>")).toBe("interview");
  });
  it("keeps a reply to your research outreach visible", () => {
    expect(classify("[Send Secure] RE: [EXTERNAL] 20-minute research interview: prior authorization", "Provider Relations <relations@aetna.com>")).toBe("interview");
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

describe("linkedInStatFromSubject", () => {
  it("reads the number out of LinkedIn's weekly analytics subject", () => {
    expect(linkedInStatFromSubject("Hillary, your posts got 756 impressions last week")).toEqual({ label: "impressions", value: 756 });
    expect(linkedInStatFromSubject("You appeared in 12 searches")).toBeNull();
    expect(linkedInStatFromSubject("Hillary, reactivate your Premium trial")).toBeNull();
  });
});
