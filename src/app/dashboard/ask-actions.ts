"use server";

import { aiConfigured, askClaude, type Turn } from "@/lib/ai/ask-claude";
import { buildSnapshot } from "@/lib/ai/snapshot";
import { numberNote, unsupportedNumbers } from "@/lib/ai/check-numbers";
import {
  answerApplied, answerBest, answerClosed, answerInterim, answerLinkedIn, answerPortfolio, answerProfile, answerWaiting, detectIntent, HELP,
} from "@/lib/dashboard/ask";
import { getDiscoveredJobs, getJobMail, getLinkedInMailStats } from "@/lib/dashboard/gmail";
import { loadApplications } from "@/lib/dashboard/linkedin-applications";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { getPortfolioStats, vercelConfigured } from "@/lib/dashboard/vercel";
import { buildContext } from "@/lib/discovery/context";
import { dedupeListings } from "@/lib/discovery/parse";
import { savedListings } from "@/lib/discovery/saved";
import { rankWithPostings } from "@/lib/discovery/rank";
import { openPipeline } from "@/lib/jobs/pipeline";
import { listPackets } from "@/lib/packets/packets";
import { FIELD_TIERS } from "@/lib/profile/schema";
import { missingFields, readProfile } from "@/lib/profile/store";
import { appendTurn, deleteChat, getChat, listChats, type ChatSummary } from "@/lib/chats/store";
import { expandQuery } from "@/lib/search/expand";
import { buildCorpus } from "@/lib/search/corpus";
import { search, searchPrompt, type DocKind, type Hit } from "@/lib/search/vector";
import { logToolCall } from "@/lib/security/audit";

/**
 * Owner-only. Two ways to answer: the local keyword helper (nothing leaves this
 * Mac) or Claude (a fixed, allow-listed summary of the search goes to
 * Anthropic; see src/lib/ai/snapshot.ts). The owner picks per question.
 */

export type SearchResult = { title: string; sub?: string; kind: string; strength: "strong" | "good" | "possible"; terms: string[]; url?: string };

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
  /** The saved chat this answer belongs to. */
  chatId?: string;
  /** Claude could not answer; not saved to the chat history. */
  failed?: boolean;
  /** Search matches, shown as cards. Saved chats keep only the text version of them. */
  results?: SearchResult[];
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
  const toRank = dedupeListings([...(discovery?.jobs ?? []), ...savedListings(jobs)]);
  const ranked = toRank.length ? await rankWithPostings(toRank, (postings) => buildContext(jobs, mail, postings)) : null;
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
  if (!result.ok) return { question, lines: [result.message], source: "claude", sent, history, failed: true };
  return {
    question,
    lines: result.text.split(/\n{2,}/),
    source: "claude",
    cost: result.costLabel,
    sent,
    note: numberNote(unsupportedNumbers(result.text, sent, question)),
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
        const ranked = await rankWithPostings(dedupeListings([...d.jobs, ...savedListings(jobs)]), (postings) => buildContext(jobs, mailForRank, postings));
        return detectIntent(question) === "interim" ? answerInterim(ranked.interim) : answerBest(ranked.best, ranked.fallback, ranked.interim.length, ranked.blocked.filter((j) => j.score >= 3).length);
      }
      case "portfolio":
        if (!vercelConfigured()) return ["The portfolio is not connected yet."];
        return answerPortfolio(await getPortfolioStats(), jobs.flatMap((j) => (j.appliedOn ? [j.appliedOn] : [])), today);
      case "linkedin":
        return answerLinkedIn(await getLinkedInMailStats());
      case "profile":
        return answerProfile((missingFields(await readProfile())).map((k) => `${k} (${FIELD_TIERS[k]})`));
      default:
        return [HELP];
    }
  } catch (e) {
    return [`I could not answer that: ${e instanceof Error ? e.message : "something went wrong"}.`];
  }
}

const KIND_LABEL: Record<DocKind, string> = { job: "job posting", pipeline: "your pipeline", program: "your programs", chat: "saved chat", mail: "email" };
const KIND_PLURAL: Record<DocKind, string> = { job: "job postings", pipeline: "pipeline jobs", program: "programs", chat: "saved chats", mail: "emails" };
const strength = (score: number) => (score >= 0.25 ? "strong match" : score >= 0.1 ? "good match" : "possible match");

function hitLine(h: Hit): string {
  const d = h.doc;
  const head = d.url ? `[${d.title.replace(/[\[\]]/g, "")}](${d.url})` : d.title;
  return `- **${head}**${d.sub ? `, ${d.sub}` : ""} (${KIND_LABEL[d.kind]}): ${strength(h.score)}${h.terms.length ? `, matched ${h.terms.join(", ")}` : ""}.`;
}

/** The chat's search mode: vector search over your own data on this Mac. If Claude is on, the top job postings (title, company and the first lines) are sent for a short read. */
async function searchAnswer(what: string, question: string, wantsClaude: boolean): Promise<AskState> {
  const corpus = await buildCorpus();
  const related = wantsClaude && aiConfigured() ? await expandQuery(what) : [];
  const hits = search(corpus.index, what, { limit: 8, related });
  const where = Object.entries(corpus.counts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${KIND_PLURAL[k as DocKind]}`).join(", ");
  const lines = hits.length
    ? [`**Search for "${what}"**: ${hits.length} match${hits.length === 1 ? "" : "es"}, best first.${related.length ? ` Claude widened it to also look for: ${related.join(", ")}.` : ""}`, hits.map(hitLine).join("\n"), `Searched ${corpus.total} items on this Mac (${where}).`]
    : [`Nothing in your hub matches "${what}". Searched ${corpus.total} items (${where}). Try a different word, or a related one such as "clinical" for "healthcare".`];
  const results: SearchResult[] = hits.map((h) => ({ title: h.doc.title, sub: h.doc.sub, kind: h.doc.kind, strength: h.score >= 0.25 ? "strong" : h.score >= 0.1 ? "good" : "possible", terms: h.terms, url: h.doc.url }));
  const state: NonNullable<AskState> = { question, lines, source: "local", history: [], results };

  const jobs = hits.filter((h) => h.doc.kind === "job").slice(0, 5);
  if (wantsClaude && aiConfigured() && jobs.length) {
    const sent = JSON.stringify({ search: what, matchingJobPostings: jobs.map((h) => ({ title: h.doc.title, company: h.doc.sub, similarity: Number(h.score.toFixed(2)), firstLines: h.doc.text.slice(0, 300) })) }, null, 1);
    try {
      const r = await askClaude({ question: `I searched my hub for "${what}". Which of these postings best fit that, and why? Two or three sentences.`, history: [], snapshotJson: sent });
      await logToolCall({ tool: "ask_claude", outcome: r.ok ? "ok" : "error" });
      if (r.ok) return { ...state, lines: [...lines, `**Claude's read**\n\n${r.text}`], source: "claude", cost: r.costLabel, sent };
    } catch {
      // the local results above still stand
    }
  }
  return state;
}

async function save(state: AskState, chatId: string | null): Promise<AskState> {
  if (!state || state.failed) return state;
  try {
    const id = await appendTurn(chatId, { question: state.question, lines: state.lines, source: state.source, note: state.note, cost: state.cost });
    return { ...state, chatId: id };
  } catch {
    // saving history must never break an answer
    return state;
  }
}

export async function askHub(_prev: AskState, formData: FormData): Promise<AskState> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
  const question = String(formData.get("question") ?? "").trim().slice(0, 300);
  if (!question) return null;
  const chatId = String(formData.get("chat") ?? "") || null;
  const wantsClaude = formData.get("mode") === "claude";
  const what = searchPrompt(question);
  if (what) {
    try {
      return await save(await searchAnswer(what, question, wantsClaude), chatId);
    } catch (e) {
      return { question, lines: [`The search could not run: ${e instanceof Error ? e.message : "something went wrong"}.`], source: "local", history: [], failed: true };
    }
  }
  let note: string | undefined;
  if (wantsClaude) {
    if (aiConfigured()) {
      try {
        return await save(await claudeAnswer(question, parseHistory(formData.get("history"))), chatId);
      } catch (e) {
        note = `Claude could not be reached (${e instanceof Error ? e.message : "error"}), so this is the local helper.`;
      }
    } else {
      note = "Claude is off because no ANTHROPIC_API_KEY is set. Add it to .env.local and restart the server. This answer is from the local helper.";
    }
  }
  return save({ question, lines: await localAnswer(question), source: "local", note, history: parseHistory(formData.get("history")) }, chatId);
}

/** Saved chats, newest first. */
export async function listChatsAction(): Promise<ChatSummary[]> {
  if (!(await isOwnerSignedIn())) return [];
  return listChats();
}

/** A saved chat as a thread the chat box can continue. */
export async function openChatAction(id: string): Promise<NonNullable<AskState>[]> {
  if (!(await isOwnerSignedIn())) return [];
  const chat = await getChat(String(id));
  if (!chat) return [];
  const claudeTurns: Turn[] = [];
  return chat.turns.map((t) => {
    if (t.source === "claude") claudeTurns.push({ q: t.question, a: t.lines.join("\n\n").slice(0, 2000) });
    return { question: t.question, lines: t.lines, source: t.source, note: t.note, cost: t.cost, history: claudeTurns.slice(-4), chatId: chat.id };
  });
}

export async function deleteChatAction(id: string): Promise<void> {
  if (!(await isOwnerSignedIn())) return;
  await deleteChat(String(id));
}
