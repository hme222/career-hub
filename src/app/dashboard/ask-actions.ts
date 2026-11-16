"use server";

import { getJobMail, getDiscoveredJobs, getLinkedInMailStats, getMercorMail } from "@/lib/dashboard/gmail";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { getPortfolioStats, vercelConfigured } from "@/lib/dashboard/vercel";
import {
  answerApplied, answerBest, answerClosed, answerInterim, answerLinkedIn, answerMercor, answerPortfolio, answerProfile, answerWaiting, detectIntent, HELP,
} from "@/lib/dashboard/ask";
import { buildContext, loadWant } from "@/lib/discovery/context";
import { rankListings } from "@/lib/discovery/score";
import { openPipeline } from "@/lib/jobs/pipeline";
import { FIELD_TIERS } from "@/lib/profile/schema";
import { missingFields, readProfile } from "@/lib/profile/store";

/** Owner-only, local: answers come from files and Gmail reads already used by the dashboard. Nothing is sent to an AI service. */

export type AskState = { question: string; lines: string[] } | null;

export async function askHub(_prev: AskState, formData: FormData): Promise<AskState> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
  const question = String(formData.get("question") ?? "").trim().slice(0, 200);
  if (!question) return null;
  const today = new Date().toISOString().slice(0, 10);
  const jobs = (() => {
    const db = openPipeline();
    try {
      return db.list();
    } finally {
      db.close();
    }
  })();
  try {
    switch (detectIntent(question)) {
      case "applied":
        return { question, lines: answerApplied(jobs) };
      case "closed":
        return { question, lines: answerClosed(jobs, await getJobMail().catch(() => [])) };
      case "waiting":
        return { question, lines: answerWaiting(await getJobMail().catch(() => []), jobs) };
      case "best":
      case "interim": {
        const d = await getDiscoveredJobs();
        const ranked = rankListings(d.jobs, buildContext(jobs, await getJobMail().catch(() => []), await loadWant()));
        return { question, lines: detectIntent(question) === "interim" ? answerInterim(ranked.interim) : answerBest(ranked.best, ranked.fallback, ranked.interim.length) };
      }
      case "portfolio": {
        if (!vercelConfigured()) return { question, lines: ["The portfolio is not connected yet."] };
        return { question, lines: answerPortfolio(await getPortfolioStats(), jobs.flatMap((j) => (j.appliedOn ? [j.appliedOn] : [])), today) };
      }
      case "linkedin":
        return { question, lines: answerLinkedIn(await getLinkedInMailStats()) };
      case "mercor":
        return { question, lines: answerMercor(await getMercorMail()) };
      case "profile": {
        const missing = missingFields(await readProfile());
        return { question, lines: answerProfile(missing.map((k) => `${k} (${FIELD_TIERS[k]})`)) };
      }
      default:
        return { question, lines: [HELP] };
    }
  } catch (e) {
    return { question, lines: [`I could not answer that: ${e instanceof Error ? e.message : "something went wrong"}.`] };
  }
}
