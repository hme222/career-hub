import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

// The server actions read Gmail, the pipeline and Claude. A render test never calls them.
vi.mock("./actions", () => ({ addToPipeline: vi.fn(), markMailDone: vi.fn(), undoMailDone: vi.fn(), changeJobStage: vi.fn() }));
vi.mock("./ask-actions", () => ({ askHub: vi.fn(), listChatsAction: vi.fn(), openChatAction: vi.fn(), deleteChatAction: vi.fn() }));
vi.mock("./program-actions", () => ({ addProgramAction: vi.fn(), updateProgramAction: vi.fn(), removeProgramAction: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { DashboardUI, type DashboardProps } from "./dashboard-ui";
import { ScoreMeter } from "./visuals";
import type { Listing } from "@/lib/discovery/parse";
import { rankListings } from "@/lib/discovery/score";
import type { PipelineRecord } from "@/lib/jobs/types";

const listing = (o: Partial<Listing> = {}): Listing => ({
  title: "Product Designer",
  company: "Acme Health",
  location: "#NewYorkCity, NY",
  url: "https://example.com/1",
  source: "UX Jobs Weekly",
  emailDate: "2026-11-15T00:00:00.000Z",
  family: "Digital Product Designer",
  employment: "full-time",
  ...o,
});

const rec = (o: Partial<PipelineRecord>): PipelineRecord => ({ id: 1, title: "Designer", company: "Co", employerDomain: "", postingUrl: "https://x.com/1", source: "manual", stage: "saved", jobKey: "k1", createdAt: "2026-11-01", updatedAt: "2026-11-01", ...o });

const baseProps = (o: Partial<DashboardProps> = {}): DashboardProps => ({
  mail: { data: [] },
  needs: { open: [], hidden: [] },
  admissions: { data: [] },
  programs: [],
  unlistedSchools: [],
  keyDates: [],
  liMail: { data: [] },
  gaReports: { data: [] },
  liApps: null,
  alerts: { data: { jobs: [], suspicious: 0, issues: 0 } },
  stats: null,
  linkedin: null,
  pipeline: { data: { all: [], stale: [] } },
  ranked: null,
  failures: [],
  firstName: "",
  packets: [],
  checkedAt: "2026-12-01T12:00:00.000Z",
  liAppsAt: null,
  today: "2026-12-01",
  ...o,
});

const render = (o: Partial<DashboardProps> = {}) => renderToStaticMarkup(createElement(DashboardUI, baseProps(o)));

describe("dashboard: no false all clear", () => {
  it("celebrates only when every source answered and nothing needs her", () => {
    expect(render()).toContain("Nothing needs you today");
  });

  it("does not celebrate when Gmail could not be read, and offers a reload", () => {
    const html = render({ failures: ["gmail"] });
    expect(html).not.toContain("Nothing needs you today");
    expect(html).toContain("Couldn&#x27;t check Gmail just now, so this list may be incomplete.");
    expect(html).toContain('href="/dashboard"');
  });

  it("lists found jobs without scores when ranking failed, and never says there are none", () => {
    const html = render({ alerts: { data: { jobs: [listing()], suspicious: 0, issues: 0 } }, ranked: null, failures: ["ranking"] });
    expect(html).not.toContain("No matching jobs");
    expect(html).toContain("Scoring didn&#x27;t finish");
    expect(html).toContain("Product Designer");
  });

  it("does not blame a closed posting on a saved job when scoring failed", () => {
    const html = render({ pipeline: { data: { all: [rec({ postingUrl: "https://jobs.example.com/9" })], stale: [] } }, failures: ["ranking"] });
    expect(html).toContain(">Not rated · scoring didn&#x27;t finish<");
    expect(html).not.toContain("could not be read (it may have closed)");
  });

  it("says no matching jobs when none were found", () => {
    expect(render()).toContain("No matching jobs");
  });
});

describe("score meter", () => {
  it("shows the number beside the pips, not only in the label", () => {
    const html = renderToStaticMarkup(createElement(ScoreMeter, { score: 4, label: "Chance of a reply" }));
    expect(html).toContain('aria-label="Chance of a reply: 4 out of 5"');
    expect(html).toContain('role="img"');
    expect(html.replace(/<[^>]+>/g, "")).toContain("4/5");
  });
});

describe("Today: follow-ups and packets", () => {
  it("lists an overdue follow-up that links to its job row, and the packets ready to review", () => {
    const job = rec({ id: 42, title: "UX Researcher", company: "Acme", stage: "applied", appliedOn: "2026-11-15", nextFollowUp: "2026-11-25", contactName: "Sam Lee", updatedAt: "2026-11-15" });
    const html = render({ pipeline: { data: { all: [job], stale: [] } }, packets: [{ slug: "acme", title: "Acme, UX Researcher", verdictLabel: "Good" }] });
    expect(html).toContain('href="#job-42"');
    expect(html).toContain('id="job-42"');
    expect(html).toContain("Follow up with Acme about UX Researcher: it was due 6 days ago (2026-11-25).");
    expect(html).toContain("1 application packet is ready to review.");
    expect(html).toContain('id="packets"');
    expect(html).toContain("2 things need you today.");
    expect(html).not.toContain("Everything else can wait");
  });
});

describe("Top picks advice line", () => {
  it("shows the concrete step, and keeps the score meaning under Why these scores", () => {
    const jobs = [listing({ company: "Globex", url: "https://x/3" })];
    const ranked = rankListings(jobs, { now: new Date("2026-11-16T12:00:00Z"), warm: new Map(), applied: new Set(), trackedKeys: new Set(), postings: new Map() });
    const html = render({ alerts: { data: { jobs, suspicious: 0, issues: 0 } }, ranked });
    const visible = html.split("Why these scores")[0];
    expect(visible).toContain("A referral or a named contact at Globex would raise this the most.");
    expect(visible).not.toContain("Expect silence");
    expect(html).toContain("Possible. Expect silence unless you get a warm intro.");
  });
});

describe("closed jobs can be reopened", () => {
  it("gives a closed row the stage control", () => {
    const html = render({ pipeline: { data: { all: [rec({ id: 9, title: "Old Role", stage: "closed" })], stale: [] } } });
    expect(html).toContain("Stage for Old Role");
  });
});

describe("Your jobs as one full-width list", () => {
  const all = [
    rec({ id: 1, title: "Saved Role", company: "Savco", stage: "saved", postingUrl: "https://www.linkedin.com/jobs/view/1", jobKey: "a" }),
    rec({ id: 2, title: "Second Saved", company: "Savco", stage: "saved", postingUrl: "https://www.linkedin.com/jobs/view/2", jobKey: "b" }),
    rec({ id: 3, title: "Applied Role", company: "Appco", stage: "applied", appliedOn: "2026-11-20", jobKey: "c" }),
    rec({ id: 4, title: "Interview Role", company: "Intco", stage: "interview", jobKey: "d" }),
  ];
  const html = render({ pipeline: { data: { all, stale: [] } } });
  const jobs = html.slice(html.indexOf(">Your jobs<"));

  it("puts heard-back, then applied (open), before saved", () => {
    const at = (t: string) => jobs.indexOf(t);
    expect(at("Interview Role")).toBeGreaterThan(-1);
    expect(at("Interview Role")).toBeLessThan(at("Applied Role"));
    expect(at("Applied Role")).toBeLessThan(at("Saved Role"));
    expect(jobs).toMatch(/<details[^>]*open=""[^>]*>\s*<summary[^>]*>\s*<h3[^>]*>Applied, waiting/);
  });

  it("uses a small chip for unrated LinkedIn jobs, with one explanation at the top", () => {
    expect(jobs.match(/>Not rated · LinkedIn</g)?.length).toBe(2);
    expect(jobs.match(/LinkedIn needs a sign-in/g)?.length).toBe(1);
    expect(jobs).not.toContain("Not rated yet:");
  });

  it("keeps real headings, labelled stage controls and row anchors", () => {
    expect(jobs).toMatch(/<h3[^>]*>Saved/);
    expect(jobs).toContain("Stage for Applied Role");
    expect(jobs).toContain('id="job-3"');
  });

  it("shows replies from email as a full-width strip above Your jobs", () => {
    const strip = html.indexOf("Replies from email");
    expect(strip).toBeGreaterThan(-1);
    expect(strip).toBeLessThan(html.indexOf(">Your jobs<"));
  });
});

describe("Your jobs when the pipeline could not be read", () => {
  it("does not say no jobs are tracked; it says the list could not be checked", () => {
    const html = render({ pipeline: { error: "Took longer than 25 seconds." }, failures: ["pipeline"] });
    const jobs = html.slice(html.indexOf(">Your jobs<"));
    expect(jobs).not.toContain("No jobs tracked yet");
    expect(jobs).toContain("Couldn&#x27;t check your job list just now, so this list may be incomplete.");
  });
});

describe("blocked jobs on the dashboard", () => {
  it("say why on the row and never read 'Apply soon'", () => {
    const jobs = [listing({ company: "Globex Health", url: "https://x/5", yearsExperience: "6" }), listing({ company: "Initech Health", url: "https://x/ok" })];
    const ranked = rankListings(jobs, { now: new Date("2026-11-16T12:00:00Z"), warm: new Map(), applied: new Set(), trackedKeys: new Set(), postings: new Map() });
    const html = render({ alerts: { data: { jobs, suspicious: 0, issues: 0 } }, ranked });
    const row = html.slice(html.indexOf("Globex Health"), html.indexOf("Why these scores", html.indexOf("Globex Health")));
    expect(row).toContain("Asks for 6 years in the field, which your resume does not show.");
    expect(row).not.toContain("Apply soon");
    const best = html.slice(html.indexOf("Worth applying to now"), html.indexOf("Ruled out for now"));
    expect(html.indexOf("Ruled out for now")).toBeGreaterThan(-1);
    expect(best).not.toContain("Globex Health");
  });
});

describe("KPI tiles when the pipeline could not be read", () => {
  it("show a dash, not zeros, with the failure line", () => {
    const html = render({ pipeline: { error: "Took longer than 25 seconds." }, failures: ["pipeline"] });
    const kpis = html.slice(html.indexOf("Applications sent"), html.indexOf("Saved to review") + 200);
    expect(kpis).not.toMatch(/>0<\/p>/);
    expect(html).toMatch(/>—<\/p>\s*<p[^>]*>Applications sent/);
    expect(html).not.toContain("Pace: applications sent per week");
  });
  it("show the counts when the pipeline was read", () => {
    expect(render()).toMatch(/>0<\/p>\s*<p[^>]*>Applications sent/);
  });
});

describe("hub side menu", () => {
  it("links to the Friends page", () => {
    expect(render()).toMatch(/href="\/admin"[^>]*>[\s\S]{0,200}Friends/);
  });
});

describe("blocked jobs in the fallback case", () => {
  it("are listed with reasons, and the heading does not claim nothing scores 3+", () => {
    const jobs = [listing({ company: "Acme Health", url: "https://x/b4", yearsExperience: "6" })];
    const ranked = rankListings(jobs, { now: new Date("2026-11-16T12:00:00Z"), warm: new Map(), applied: new Set(), trackedKeys: new Set(), postings: new Map() });
    expect(ranked.fallback).toBe(true);
    const html = render({ alerts: { data: { jobs, suspicious: 0, issues: 0 } }, ranked });
    expect(html).not.toContain("Nothing scores 3 or higher right now");
    expect(html).toContain("Ruled out for now");
    expect(html).toContain("Acme Health");
  });
});

describe("round 3 copy fixes", () => {
  const ctxNow = { now: new Date("2026-11-16T12:00:00Z"), warm: new Map(), applied: new Set<string>(), trackedKeys: new Set<string>(), postings: new Map() };

  it("does not claim each job was rated from its full posting", () => {
    const jobs = [listing()];
    const html = render({ alerts: { data: { jobs, suspicious: 0, issues: 0 } }, ranked: rankListings(jobs, ctxNow) });
    expect(html).not.toContain("rated from its full posting");
  });

  it("shows a block reason on a saved row, not on an applied or interview row", () => {
    const blockedUrl = "https://example.com/6y";
    const ranked = rankListings([listing({ url: blockedUrl, yearsExperience: "6" })], ctxNow);
    const reason = "Asks for 6 years in the field";
    const saved = render({ pipeline: { data: { all: [rec({ id: 1, stage: "saved", postingUrl: blockedUrl })], stale: [] } }, ranked });
    expect(saved.slice(saved.indexOf(">Your jobs<"))).toContain(reason);
    const applied = render({ pipeline: { data: { all: [rec({ id: 1, stage: "interview", postingUrl: blockedUrl })], stale: [] } }, ranked });
    expect(applied.slice(applied.indexOf(">Your jobs<"))).not.toContain(reason);
  });

  it("words the KPI failure for counts, not a list", () => {
    const html = render({ pipeline: { error: "x" }, failures: ["pipeline"] });
    expect(html).toContain("Couldn&#x27;t read your job list just now, so these counts are not shown.");
  });
});

describe("dashboard: stated pay and a crowded Today", () => {
  const ctx = { now: new Date("2026-11-16T12:00:00Z"), warm: new Map(), applied: new Set<string>(), trackedKeys: new Set<string>(), postings: new Map() };

  it("shows a stated pay range on a found job, and nothing where the board states none", () => {
    const jobs = [listing({ title: "Senior Product Designer", url: "https://jobs.ashbyhq.com/rula/1", source: "Company careers page", pay: "$180k–$221k" }), listing({ title: "UX Researcher", url: "https://jobs.ashbyhq.com/rula/2", family: "UX Researcher", source: "Company careers page" })];
    const html = render({ alerts: { data: { jobs, suspicious: 0, issues: 0 } }, ranked: rankListings(jobs, ctx) });
    expect(html).toContain("$180k–$221k");
    expect(html).not.toContain("undefined");
    const none = [listing({ title: "UX Researcher", url: "https://jobs.ashbyhq.com/rula/2", family: "UX Researcher", source: "Company careers page" })];
    const bare = render({ alerts: { data: { jobs: none, suspicious: 0, issues: 0 } }, ranked: rankListings(none, ctx) });
    expect(bare).not.toMatch(/\$\d/); // no range is made up for a role that states none
  });

  it("puts old follow-up dates in one calm Today line and leads the numbers with zero replies", () => {
    const applied = Array.from({ length: 10 }, (_, i) => rec({ id: i + 1, jobKey: `k${i}`, postingUrl: `https://x.com/${i}`, stage: "applied", appliedOn: "2026-10-01", nextFollowUp: "2026-10-20", updatedAt: "2026-11-25" }));
    const html = render({ pipeline: { data: { all: applied, stale: [] } } });
    expect(html).toContain("10 follow-up dates passed more than 14 days ago.");
    expect(html).not.toContain("Follow up with Co about Designer");
    expect(html).toContain("None of your 10 applications has a real reply on record.");
  });
});

describe("dashboard: no follow-up nobody chose", () => {
  it("shows no follow-up line or date for an applied job whose only date was set automatically", () => {
    const j = rec({ id: 1, stage: "applied", appliedOn: "2026-10-01", nextFollowUp: "2026-10-11", updatedAt: "2026-11-25" });
    const html = render({ pipeline: { data: { all: [j], stale: [] } } });
    expect(html).not.toContain("follow-up due");
    expect(html).not.toContain("follow-up dates passed");
    expect(html).not.toContain("Follow up with");
  });
});

describe("staleNotesFor", () => {
  it("names each card showing an old copy, with when and why, and skips fresh ones", async () => {
    const { staleNotesFor } = await import("./dashboard-ui");
    const notes = staleNotesFor([
      ["Job emails", { data: [], staleAt: "2026-12-07T17:00:00.000Z", staleReason: "Gmail list did not answer within 10 seconds" }],
      ["Job alerts", { data: [] }],
    ]);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("Job emails: showing the copy from");
    expect(notes[0]).toContain("Gmail list did not answer within 10 seconds");
  });
});

describe("hubRating", () => {
  const ranked = { all: [{ url: "https://jobs.ashbyhq.com/pureapp/59b9?utm=x", score: 1, fit: 1 }] };
  it("shows the hub's own scores for the packet's posting, ignoring query strings and trailing slashes", async () => {
    const { hubRating } = await import("./dashboard-ui");
    expect(hubRating("https://jobs.ashbyhq.com/pureapp/59b9/", ranked)).toBe("The hub rates this 1/5 for a reply and 1/5 for fit.");
  });
  it("says nothing when the posting is not scored or there is no posting", async () => {
    const { hubRating } = await import("./dashboard-ui");
    expect(hubRating("https://example.com/x", ranked)).toBeNull();
    expect(hubRating(null, ranked)).toBeNull();
    expect(hubRating("https://jobs.ashbyhq.com/pureapp/59b9", null)).toBeNull();
  });
});

describe("staleNeedsReconnect", () => {
  it("is true when a stale card failed with a 401, false for a timeout", async () => {
    const { staleNeedsReconnect } = await import("./dashboard-ui");
    expect(staleNeedsReconnect(["Job emails: showing the copy from Dec 7. Gmail list error 401"])).toBe(true);
    expect(staleNeedsReconnect(["Job emails: showing the copy from Dec 7. Gmail list did not answer within 10 seconds"])).toBe(false);
    expect(staleNeedsReconnect([])).toBe(false);
  });
});

describe("dashboard: who is finding you, at a glance", () => {
  const stats = (o: Record<string, unknown> = {}) => ({
    data: {
      pageviews: 4,
      visitors: 3,
      daily: [{ day: "2026-11-29", pageviews: 4, visitors: 3 }],
      history: [{ day: "2026-11-29", pageviews: 4, visitors: 3 }],
      topRoutes: [],
      paths: [{ label: "/r/test", pageviews: 1 }],
      topReferrers: [],
      countries: [],
      ...o,
    },
  });

  it("states how much traffic can be tied to an application and shows source ages", () => {
    const html = render({ stats: stats() as never });
    expect(html).toContain("1 of 4 page views can be tied to an application");
    expect(html).toContain("Vercel traffic: 2 days old");
    expect(html).toContain("Google Analytics report: no data yet");
  });

  it("does not show a percentage for a handful of visits", () => {
    const html = render({ stats: stats() as never });
    expect(html).not.toContain("· 100%");
    expect(html).toContain("1 of 1");
  });
});

describe("dashboard: course-principle strips", () => {
  it("shows Best next steps from the ranked list, with the full list one link away", () => {
    const job = { title: "Lead Designer", company: "Globex", url: "https://x/9", score: 4, fit: 5, next: "Ask for a referral", source: "S", emailDate: "2026-11-15T00:00:00.000Z", family: "Digital Product Designer", employment: "full-time" };
    const ranked = { all: [job], best: [job], nearest: [], blocked: [], interim: [], fallback: false, skipped: 0 };
    const html = render({ ranked: ranked as never });
    expect(html).toContain('data-testid="best-next"');
    expect(html).toContain("Lead Designer");
    expect(html).toContain("reply 4/5 · fit 5/5");
    expect(html).toContain('href="#matches"');
  });

  it("shows no Best next steps when nothing is ranked", () => {
    expect(render()).not.toContain('data-testid="best-next"');
  });

  it("warns on the reply tile when closed applications have no reply date", () => {
    const sent = Array.from({ length: 10 }, (_, i) => rec({ id: i + 1, title: `Role ${i}`, stage: "closed", appliedOn: "2026-11-10", jobKey: `k${i}` }));
    const html = render({ pipeline: { data: { all: sent, stale: [] } } });
    expect(html).toContain("10 closed have no reply date, so this may be low");
  });

  it("puts the stale detail behind a count line", () => {
    const html = render({ failures: [], alerts: { data: { jobs: [], suspicious: 0, issues: 0 } } });
    expect(html).not.toContain("What failed");
  });
});
