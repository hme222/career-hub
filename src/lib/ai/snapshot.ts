import type { LinkedInMailStat, MailItem } from "@/lib/dashboard/gmail";
import type { LinkedInApplication } from "@/lib/dashboard/linkedin-applications";
import { summarize } from "@/lib/dashboard/linkedin-applications";
import { funnel } from "@/lib/dashboard/overview";
import { caseStudyShare, channels } from "@/lib/dashboard/portfolio-insight";
import type { PortfolioStats } from "@/lib/dashboard/vercel";
import type { Scored } from "@/lib/discovery/score";
import type { PipelineRecord } from "@/lib/jobs/types";

/**
 * Exactly what the "Ask your hub" bot may send to Anthropic. Built from an
 * allow-list: each field below is copied by name, so a new field added
 * elsewhere (a note, a contact, a posting link, a phone number) can never
 * reach the model by accident. Never included: profile values (name, email,
 * phone, address, salary), notes, posting descriptions and links, contact
 * names, email bodies, resumes, cover letters, tokens.
 */

const cap = (s: string | undefined, n = 120): string => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

export type SnapshotInput = {
  today: string;
  pipeline: PipelineRecord[];
  mail: MailItem[];
  ranked: { best: Scored[]; interim: Scored[]; fallback: boolean } | null;
  portfolio: PortfolioStats | null;
  linkedInStat: LinkedInMailStat | null;
  linkedInApps: LinkedInApplication[] | null;
  /** Names of profile fields that are still empty. Never values. */
  missingProfileFields: string[];
  packets: { title: string; verdictLabel: string }[];
};

export function buildSnapshot(i: SnapshotInput): Record<string, unknown> {
  const p = i.portfolio;
  const f = funnel(i.pipeline, i.today);
  return {
    today: i.today,
    // Counted by code over the whole pipeline (the list below is cut at 80), so the model quotes a figure instead of counting.
    counts: {
      sent: f.sent,
      sentLast30: f.sentLast30,
      answeredByAPerson: f.replied,
      interviews: f.interviews,
      offers: f.offers,
      waiting: f.waiting,
      closed: f.closed,
      saved: f.saved,
      replyRatePercent: f.replyRate === null ? null : Math.round(f.replyRate * 100),
    },
    pipeline: i.pipeline.slice(0, 80).map((j) => ({
      title: cap(j.title),
      company: cap(j.company, 80),
      stage: j.stage,
      appliedOn: j.appliedOn ?? null,
      hadReferral: j.referralStatus === "referred",
    })),
    recentEmails: i.mail
      .filter((m) => m.status !== "noise")
      .slice(0, 30)
      .map((m) => ({ company: cap(m.company, 60), subject: cap(m.subject), status: m.status, date: m.date.slice(0, 10) })),
    bestMatches: i.ranked
      ? {
          nothingScoresFourYet: i.ranked.fallback,
          fullTime: i.ranked.best.slice(0, 10).map((s) => ({
            title: cap(s.title),
            company: cap(s.company, 80),
            roleFamily: s.family,
            chanceOfReply1to5: s.score,
            backgroundFit1to5: s.fit,
            fitBasis: s.fitBasis === "posting" ? "read from the posting" : "title only",
            fitReasons: s.fitReasons.slice(0, 3).map((r) => cap(r, 160)),
            nextStep: s.next,
            reasons: s.reasons.slice(0, 3).map((r) => cap(r, 160)),
            source: s.source,
            listed: s.emailDate.slice(0, 10),
          })),
          contractOrPartTime: i.ranked.interim.slice(0, 5).map((s) => ({ title: cap(s.title), company: cap(s.company, 80) })),
        }
      : null,
    portfolioLast30Days: p
      ? {
          visitors: p.visitors,
          pageViews: p.pageviews,
          shareOfViewsOnCaseStudies: Math.round(caseStudyShare(p.paths, p.pageviews) * 100),
          topPages: p.topRoutes.slice(0, 5).map((r) => ({ path: cap(r.label, 60), views: r.pageviews })),
          trafficSources: channels(p.topReferrers),
          usVisitorShare: usShare(p),
        }
      : null,
    linkedIn: {
      latestAnalyticsEmail: i.linkedInStat
        ? { value: i.linkedInStat.value, label: i.linkedInStat.label, date: i.linkedInStat.date.slice(0, 10) }
        : null,
      applicationHistory: i.linkedInApps ? applicationSummary(i.linkedInApps, i.today) : null,
    },
    profileFieldsStillEmpty: i.missingProfileFields.slice(0, 30),
    applicationPacketsReady: i.packets.map((k) => ({ title: cap(k.title), verdict: k.verdictLabel })),
  };
}

function usShare(p: PortfolioStats): number | null {
  const total = p.countries.reduce((a, c) => a + c.visitors, 0);
  const us = p.countries.find((c) => c.label === "US")?.visitors ?? 0;
  return total ? Math.round((us / total) * 100) : null;
}

function applicationSummary(apps: LinkedInApplication[], today: string) {
  const s = summarize(apps, today);
  return { total: s.total, thisYear: s.thisYear, last90Days: s.last90, latest: s.lastApplied };
}
