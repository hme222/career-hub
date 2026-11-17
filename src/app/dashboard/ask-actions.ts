"use server";

import { aiConfigured, askClaude, type Turn } from "@/lib/ai/ask-claude";
import { buildSnapshot } from "@/lib/ai/snapshot";
import {
  answerApplied, answerBest, answerClosed, answerInterim, answerLinkedIn, answerMercor, answerPortfolio, answerProfile, answerWaiting, detectIntent, HELP,
} from "@/lib/dashboard/ask";
import { getDiscoveredJobs, getJobMail, getLinkedInMailStats, getMercorMail } from "@/lib/dashboard/gmail";
import { loadApplications } from "@/lib/dashboard/linkedin-applications";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { getPortfolioStats, vercelConfigured } from "@/lib/dashboard/vercel";
import { buildContext } from "@/lib/discovery/context";
import { rankWithPostings } from "@/lib/discovery/rank";
import { openPipeline } from "@/lib/jobs/pipeline";
import { listPackets } from "@/lib/packets/packets";
import { FIELD_TIERS } from "@/lib/profile/schema";
import { missingFields, readProfile } from "@/lib/profile/store";
import { logToolCall } from "@/lib/security/audit";

/**
 * Owner-only. Two ways to answer: the local keyword helper (nothing leaves this
 * Mac) or Claude (a fixed, allow-listed summary of the search goes to
 * Anthropic; see src/lib/ai/snapshot.ts). The owner picks per question.
 */

export type AskState = {
  question: string;
  lines: string[];
  source: "claude" | "local";
  /** A line about what happened, such as the key being missing. */
  note?: string;
  cost?: string;
  /** The exact JSON that was sent to Anthropic, so it can be inspected. */
  sent?: string;
  /** The last few exchanges, sent back with the next question so a follow-up has context. */
  history: Turn[];
} | null;

function parseHistory(raw: FormDataEntryValue | null): Turn[] {
  try {
    const v = JSON.parse(String(raw ?? "[]")) as unknown;
    if (!Array.isArray(v)) return [];
    return v
      .flatMap((t) => (t && typeof t.q === "string" && typeof t.a === "string" ? [{ q: t.q.slice(0, 300), a: t.a.slice(0, 2000) }] : []))
      .slice(-4);
  } catch {
    return [];
  }
}

async function readPipeline() {
  const db = openPipeline();
  try {
    return db.list();
  } finally {
    db.close();
  }
}

async function claudeAnswer(question: string, history: Turn[]): Promise<AskState> {
  const today = new Date().toISOString().slice(0, 10);
  const jobs = await readPipeline();
  const [mail, discovery, portfolio, liStats, liApps, profile, packets] = await Promise.all([
    getJobMail().catch(() => []),
    getDiscoveredJobs().catch(() => null),
    vercelConfigured() ? getPortfolioStats().catch(() => null) : Promise.resolve(null),
    getLinkedInMailStats().catch(() => []),
    loadApplications(),
    readProfile().catch(() => null),
    listPackets().catch(() => []),
  ]);
  const ranked = discovery ? await rankWithPostings(discovery.jobs, (postings) => buildContext(jobs, mail, postings)) : null;
  const snapshot = buildSnapshot({
    today,
    pipeline: jobs,
    mail,
    ranked,
    portfolio,
    linkedInStat: liStats[0] ?? null,
    linkedInApps: liApps,
    missingProfileFields: profile ? missingFields(profile).map((k) => `${k} (${FIELD_TIERS[k]})`) : [],
    packets: packets.map((p) => ({ title: p.title, verdictLabel: p.verdictLabel })),
  });
  const sent = JSON.stringify(snapshot, null, 1);
  const result = await askClaude({ question, history, snapshotJson: sent });
  await logToolCall({ tool: "ask_claude", outcome: result.ok ? "ok" : "error" });
  if (!result.ok) return { question, lines: [result.message], source: "claude", sent, history };
  return {
    question,
    lines: result.text.split(/\n{2,}/),
    source: "claude",
    cost: result.costLabel,
    sent,
    history: [...history, { q: question, a: result.text }].slice(-4),
  };
}

async function localAnswer(question: string): Promise<string[]> {
  const today = new Date().toISOString().slice(0, 10);
  const jobs = await readPipeline();
  try {
    switch (detectIntent(question)) {
      case "applied":
        return answerApplied(jobs);
      case "closed":
        return answerClosed(jobs, await getJobMail().catch(() => []));
      case "waiting":
        return answerWaiting(await getJobMail().catch(() => []), jobs);
      case "best":
      case "interim": {
        const d = await getDiscoveredJobs();
        const mailForRank = await getJobMail().catch(() => []);
        const ranked = await rankWithPostings(d.jobs, (postings) => buildContext(jobs, mailForRank, postings));
        return detectIntent(question) === "interim" ? answerInterim(ranked.interim) : answerBest(ranked.best, ranked.fallback, ranked.interim.length);
      }
      case "portfolio":
        if (!vercelConfigured()) return ["The portfolio is not connected yet."];
        return answerPortfolio(await getPortfolioStats(), jobs.flatMap((j) => (j.appliedOn ? [j.appliedOn] : [])), today);
      case "linkedin":
        return answerLinkedIn(await getLinkedInMailStats());
      case "mercor":
        return answerMercor(await getMercorMail());
      case "profile":
        return answerProfile((missingFields(await readProfile())).map((k) => `${k} (${FIELD_TIERS[k]})`));
      default:
        return [HELP];
    }
  } catch (e) {
    return [`I could not answer that: ${e instanceof Error ? e.message : "something went wrong"}.`];
  }
}

export async function askHub(_prev: AskState, formData: FormData): Promise<AskState> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
  const question = String(formData.get("question") ?? "").trim().slice(0, 300);
  if (!question) return null;
  const wantsClaude = formData.get("mode") === "claude";
  let note: string | undefined;
  if (wantsClaude) {
    if (aiConfigured()) {
      try {
        return await claudeAnswer(question, parseHistory(formData.get("history")));
      } catch (e) {
        note = `Claude could not be reached (${e instanceof Error ? e.message : "error"}), so this is the local helper.`;
      }
    } else {
      note = "Claude is off because no ANTHROPIC_API_KEY is set. Add it to .env.local and restart the server. This answer is from the local helper.";
    }
  }
  return { question, lines: await localAnswer(question), source: "local", note, history: parseHistory(formData.get("history")) };
}
