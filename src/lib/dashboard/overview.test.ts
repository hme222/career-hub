import { describe, expect, it } from "vitest";
import type { PipelineRecord } from "@/lib/jobs/types";
import { closedMissingReply, followUpsDue, funnel, keyDates, paceSummary, repliesHeadline, replyTileNote, todayQueue, wasSent } from "./overview";

describe("paceSummary", () => {
  const weeks = (counts: number[]) => counts.map((count, i) => ({ weekStart: `2026-10-${String(i + 1).padStart(2, "0")}`, count }));
  it("reports this week (the last bucket), the 8-week average to one decimal, and the best week", () => {
    expect(paceSummary(weeks([0, 2, 5, 1, 0, 8, 3, 4]))).toEqual({ thisWeek: 4, average: 2.9, best: 8 });
  });
  it("is all zeros for no weeks or an empty stretch", () => {
    expect(paceSummary([])).toEqual({ thisWeek: 0, average: 0, best: 0 });
    expect(paceSummary(weeks([0, 0, 0]))).toEqual({ thisWeek: 0, average: 0, best: 0 });
  });
});

const rec = (o: Partial<PipelineRecord>): PipelineRecord => ({ id: 1, title: "t", company: "c", employerDomain: "", postingUrl: "https://x.com", source: "manual", stage: "saved", jobKey: "k", createdAt: "", updatedAt: "", ...o });
const today = "2026-11-18";

describe("funnel", () => {
  it("counts sent, replied and the rate only with enough applications", () => {
    const few = [rec({ stage: "applied", appliedOn: "2026-11-10" }), rec({ stage: "interview", appliedOn: "2026-10-01" })];
    const f = funnel(few, today);
    expect(f.sent).toBe(2);
    expect(f.replied).toBe(1);
    expect(f.replyRate).toBeNull();
    const many = [...Array.from({ length: 9 }, () => rec({ stage: "closed", appliedOn: "2026-05-01" })), rec({ stage: "replied", appliedOn: "2026-06-01" })];
    expect(funnel(many, today).replyRate).toBe(0.1);
  });
  it("still counts a reply after the job is closed, and never counts a closed job with no reply date", () => {
    // Worked by hand: 10 sent. Answered at some point: 1 in interview now + 1 closed with a reply date = 2. Rate 2 / 10 = 0.2.
    const jobs = [
      ...Array.from({ length: 7 }, (_, i) => rec({ id: i + 1, stage: "applied", appliedOn: "2026-11-01" })),
      rec({ id: 8, stage: "interview", appliedOn: "2026-10-01" }),
      rec({ id: 9, stage: "closed", appliedOn: "2026-09-01", repliedOn: "2026-09-10" }),
      rec({ id: 10, stage: "closed", appliedOn: "2026-09-01" }),
    ];
    const f = funnel(jobs, today);
    expect(f.sent).toBe(10);
    expect(f.replied).toBe(2);
    expect(f.replyRate).toBeCloseTo(0.2);
    expect(f.waiting).toBe(7);
    expect(f.closed).toBe(2);
  });
  it("ignores a reply date on a job that was never sent", () => {
    const jobs = [
      ...Array.from({ length: 10 }, (_, i) => rec({ id: i + 1, stage: "applied", appliedOn: "2026-11-01" })),
      rec({ id: 11, stage: "closed", repliedOn: "2026-09-10" }),
    ];
    expect(funnel(jobs, today).replied).toBe(0);
    expect(funnel(jobs, today).replyRate).toBe(0);
  });
  it("does not count saved jobs as sent", () => {
    expect(funnel([rec({ stage: "saved" }), rec({ stage: "fit-checked" })], today)).toMatchObject({ sent: 0, saved: 2 });
  });
  it("counts the last 30 days and builds 8 weekly buckets ending today", () => {
    const f = funnel([rec({ stage: "applied", appliedOn: "2026-11-18" }), rec({ stage: "applied", appliedOn: "2026-10-01" })], today);
    expect(f.sentLast30).toBe(1);
    expect(f.weekly).toHaveLength(8);
    expect(f.weekly.at(-1)).toEqual({ weekStart: "2026-11-12", count: 1 });
  });
});

describe("keyDates", () => {
  const p = { id: "a", school: "Pratt", program: "MS IXD", deadline: "2027-01-15", dates: [{ date: "2026-12-01", label: "Financial aid" }], stage: "researching" };
  it("lists deadlines, extra dates and the nudge date, soonest first", () => {
    const ks = keyDates([p], () => [{ status: "waiting", lastDate: "2026-11-18T10:00:00Z", sentCount: 1 }], today);
    expect(ks.map((k) => [k.date, k.kind])).toEqual([["2026-11-25", "nudge"], ["2026-12-01", "custom"], ["2027-01-15", "deadline"]]);
    expect(ks[0].daysLeft).toBe(7);
  });
  it("adds no nudge when they wrote last", () => {
    expect(keyDates([p], () => [{ status: "replied", lastDate: "2026-11-18T10:00:00Z", sentCount: 1 }], today).some((k) => k.kind === "nudge")).toBe(false);
  });
});

describe("todayQueue", () => {
  it("puts urgent items first and ignores far dates", () => {
    const kd = keyDates([{ id: "a", school: "SVA", program: "", deadline: "2026-11-20", dates: [{ date: "2027-03-01", label: "Decision" }], stage: "x" }], () => [], today);
    const q = todayQueue({ answers: 0, programsWaitingOnYou: [], keyDates: kd, quiet: 3, followUps: [], packetsReady: 0, today });
    expect(q[0].text).toContain("SVA: application deadline in 2 days");
    expect(q).toHaveLength(2);
  });
  it("is empty when nothing needs you", () => {
    expect(todayQueue({ answers: 0, programsWaitingOnYou: [], keyDates: [], quiet: 0, followUps: [], packetsReady: 0, today })).toEqual([]);
  });

  const base = { answers: 0, programsWaitingOnYou: [], keyDates: [], quiet: 0, followUps: [], packetsReady: 0, today };

  it("adds a follow-up due today (not urgent) and an overdue one (urgent), each linking to its job row", () => {
    const due = followUpsDue(
      [
        rec({ id: 7, title: "UX Researcher", company: "Acme", stage: "applied", nextFollowUp: "2026-11-18", updatedAt: "2026-11-08" }),
        rec({ id: 8, title: "Product Designer", company: "Globex", stage: "interview", nextFollowUp: "2026-11-15", updatedAt: "2026-11-05" }),
      ],
      today,
    );
    const q = todayQueue({ ...base, followUps: due });
    expect(q).toHaveLength(2);
    expect(q[0]).toMatchObject({ urgent: true, href: "#job-8" });
    expect(q[0].text).toBe("Follow up with Globex about Product Designer: it was due 3 days ago (2026-11-15).");
    expect(q[1]).toMatchObject({ urgent: false, href: "#job-7" });
    expect(q[1].text).toBe("Follow up with Acme about UX Researcher today.");
  });

  it("adds one item when packets are ready to review", () => {
    expect(todayQueue({ ...base, packetsReady: 2 })).toEqual([{ emoji: "📝", text: "2 application packets are ready to review.", href: "#packets", urgent: false }]);
    expect(todayQueue({ ...base, packetsReady: 1 })[0].text).toBe("1 application packet is ready to review.");
  });

  it("keeps the existing items and puts urgent ones first", () => {
    const q = todayQueue({ ...base, answers: 1, quiet: 2, packetsReady: 1, followUps: [{ id: 3, title: "T", company: "C", nextFollowUp: "2026-11-10" }] });
    expect(q.map((i) => i.urgent)).toEqual([true, true, false, false]);
    expect(q[0].href).toBe("#needs-answer");
    expect(q[1].href).toBe("#job-3");
  });
});

describe("followUpsDue", () => {
  it("takes open applications whose follow-up date is today or earlier", () => {
    const all = [
      rec({ id: 1, stage: "applied", nextFollowUp: "2026-11-18", updatedAt: "2026-11-08" }),
      rec({ id: 2, stage: "applied", nextFollowUp: "2026-11-19", updatedAt: "2026-11-09" }),
      rec({ id: 3, stage: "closed", nextFollowUp: "2026-11-01", updatedAt: "2026-11-01" }),
      rec({ id: 4, stage: "saved", nextFollowUp: "2026-11-01", updatedAt: "2026-11-01" }),
      rec({ id: 5, stage: "offer", nextFollowUp: "2026-11-17", updatedAt: "2026-11-10" }),
      rec({ id: 6, stage: "applied", updatedAt: "2026-11-10" }),
    ];
    expect(followUpsDue(all, today).map((j) => j.id)).toEqual([5, 1]);
  });
  it("leaves out applications that have gone quiet: the quiet item already covers them", () => {
    expect(followUpsDue([rec({ id: 1, stage: "applied", nextFollowUp: "2026-08-20", updatedAt: "2026-08-10" })], today)).toEqual([]);
  });
  it("lists the most overdue first", () => {
    const all = [rec({ id: 1, stage: "applied", nextFollowUp: "2026-11-17", updatedAt: "2026-11-07" }), rec({ id: 2, stage: "applied", nextFollowUp: "2026-11-12", updatedAt: "2026-11-02" })];
    expect(followUpsDue(all, today).map((j) => j.id)).toEqual([2, 1]);
  });
});

describe("closedMissingReply", () => {
  it("lists only closed jobs that were sent and have no reply date", () => {
    // Worked by hand: ids 1 and 2 qualify. 3 has a reply date, 4 was never sent, 5 is still open.
    const jobs = [
      rec({ id: 1, stage: "closed", appliedOn: "2026-09-01" }),
      rec({ id: 2, stage: "closed", appliedOn: "2026-10-01" }),
      rec({ id: 3, stage: "closed", appliedOn: "2026-09-01", repliedOn: "2026-09-10" }),
      rec({ id: 4, stage: "closed" }),
      rec({ id: 5, stage: "applied", appliedOn: "2026-11-01" }),
    ];
    expect(closedMissingReply(jobs).map((j) => j.id)).toEqual([1, 2]);
    expect(wasSent(jobs[3])).toBe(false);
    expect(wasSent(jobs[4])).toBe(true);
  });
});

describe("follow-ups on Today", () => {
  const today = "2026-12-07";
  const base = { answers: 0, programsWaitingOnYou: [] as string[], keyDates: [], quiet: 0, packetsReady: 0, today };
  const fu = (id: number, company: string, nextFollowUp: string) => ({ id, title: "T", company, nextFollowUp });

  it("keeps up to three recent follow-ups as separate lines", () => {
    const q = todayQueue({ ...base, followUps: [fu(1, "A", "2026-11-26"), fu(2, "B", "2026-11-28"), fu(3, "C", "2026-12-03")] });
    expect(q).toHaveLength(3);
    expect(q.every((i) => i.urgent)).toBe(true);
  });

  it("folds four or more recent follow-ups into one line that names the oldest and links to the job list", () => {
    const q = todayQueue({ ...base, followUps: [fu(1, "Flatiron", "2026-12-01"), fu(2, "B", "2026-12-02"), fu(3, "C", "2026-12-03"), fu(4, "D", "2026-12-04")] });
    expect(q).toEqual([{ emoji: "📨", text: "4 follow-ups are due. The oldest is Flatiron, 6 days overdue.", href: "#job-search", urgent: true }]);
  });

  it("is not urgent when the oldest is only due today", () => {
    const q = todayQueue({ ...base, followUps: [fu(1, "A", today), fu(2, "B", today), fu(3, "C", today), fu(4, "D", today)] });
    expect(q[0]).toMatchObject({ text: "4 follow-ups are due today.", urgent: false });
  });

  it("treats a date 14 days late as recent and 15 days late as old", () => {
    expect(todayQueue({ ...base, followUps: [fu(1, "A", "2026-11-23")] })[0].text).toContain("14 days ago");
    const old = todayQueue({ ...base, followUps: [fu(1, "A", "2026-11-22")] });
    expect(old).toEqual([{ emoji: "📨", text: "1 follow-up date passed more than 14 days ago. Open your job search to follow up, reset the date or close the job.", href: "#job-search", urgent: false }]);
  });

  it("puts old follow-ups in one calm line, never urgent, so a backlog does not bury what is recent", () => {
    const q = todayQueue({ ...base, followUps: [fu(1, "Mount Sinai", "2026-11-06"), fu(2, "B", "2026-11-09"), fu(3, "C", "2026-11-13"), fu(4, "Flatiron", "2026-11-26")] });
    expect(q.map((i) => [i.text, i.urgent])).toEqual([
      ["Follow up with Flatiron about T: it was due 11 days ago (2026-11-26).", true],
      ["3 follow-up dates passed more than 14 days ago. Open your job search to follow up, reset the date or close the job.", false],
    ]);
  });

  it("still lists answers and programs waiting on you as their own lines", () => {
    const q = todayQueue({ ...base, answers: 1, programsWaitingOnYou: ["Bentley University"], followUps: [fu(1, "A", "2026-12-01"), fu(2, "B", "2026-12-02"), fu(3, "C", "2026-12-03"), fu(4, "D", "2026-12-04")] });
    expect(q).toHaveLength(3);
  });
});

describe("repliesHeadline", () => {
  const sent = (n: number, o: Partial<PipelineRecord> = {}) => Array.from({ length: n }, (_, i) => rec({ id: i + 1, stage: "applied", appliedOn: "2026-10-01", ...o }));
  const today = "2026-12-07";

  it("says nothing until 10 are sent, because a rate on fewer is noise", () => {
    expect(repliesHeadline(sent(9), today)).toBeNull();
  });

  it("says none on record, not none, and counts referrals", () => {
    const all = [...sent(9), rec({ id: 99, stage: "applied", appliedOn: "2026-11-01", referralStatus: "referred" })];
    expect(repliesHeadline(all, today)).toBe("None of your 10 applications has a real reply on record. 1 of them went in with a referral.");
  });

  it("says plainly that closed applications with no reply date could be hiding a reply", () => {
    const all = [...sent(8), ...sent(2, { stage: "closed" }).map((j, i) => ({ ...j, id: 200 + i }))];
    expect(repliesHeadline(all, today)).toBe("None of your 10 applications has a real reply on record. 2 closed ones have no reply date, so a reply to any of them is not counted yet.");
  });

  it("says nothing once any application has had a real reply", () => {
    expect(repliesHeadline([...sent(10), rec({ id: 50, stage: "replied", appliedOn: "2026-11-01" })], today)).toBeNull();
  });
});

describe("followUpsDue ignores dates nobody chose", () => {
  const today = "2026-12-07";
  it("leaves out the 10-days-after-Applied date on a job with no contact, and keeps one with a contact or set by hand", () => {
    const all = [
      rec({ id: 1, stage: "applied", appliedOn: "2026-11-03", nextFollowUp: "2026-11-13", updatedAt: "2026-11-30" }),
      rec({ id: 2, stage: "applied", appliedOn: "2026-11-03", nextFollowUp: "2026-11-13", contactName: "Sam Lee", updatedAt: "2026-11-30" }),
      rec({ id: 3, stage: "applied", appliedOn: "2026-11-03", nextFollowUp: "2026-11-25", updatedAt: "2026-11-30" }),
    ];
    expect(followUpsDue(all, today).map((j) => j.id)).toEqual([2, 3]);
  });
});

describe("replyTileNote", () => {
  const f = (o: object) => ({ sent: 20, replyRate: 0.1, ...o }) as never;
  it("gives the rate when there is one", () => {
    expect(replyTileNote(f({}), 0)).toBe("10% of 20 sent");
  });
  it("says too few sent when there is no rate", () => {
    expect(replyTileNote(f({ sent: 4, replyRate: null }), 0)).toBe("too few sent for a rate");
  });
  it("warns that closed applications with no reply date make the rate a floor", () => {
    expect(replyTileNote(f({}), 3)).toBe("10% of 20 sent · 3 closed have no reply date, so this may be low");
    expect(replyTileNote(f({}), 1)).toBe("10% of 20 sent · 1 closed has no reply date, so this may be low");
  });
});
