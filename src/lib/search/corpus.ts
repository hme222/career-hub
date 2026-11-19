import { loadChats } from "@/lib/chats/store";
import { getJobMail, getDiscoveredJobs } from "@/lib/dashboard/gmail";
import { loadPostingCache } from "@/lib/discovery/postings";
import { jobKey } from "@/lib/jobs/job-key";
import { openPipeline } from "@/lib/jobs/pipeline";
import { isSent } from "@/lib/packets/status";
import { loadPrograms } from "@/lib/programs/store";
import { buildIndex, type Doc, type Index } from "./vector";

/**
 * Everything the chat can search, gathered when a search is asked for and never
 * stored: job postings already read, your pipeline, programs and notes, saved
 * chats, and recent job mail (subjects and previews only). Posting text is a
 * stranger's writing and is only ever matched against, never followed.
 */

const host = (u: string) => {
  try {
    return new URL(u).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

export type Corpus = { index: Index; counts: Record<Doc["kind"], number>; total: number; hiddenSent: number };

export async function buildCorpus(): Promise<Corpus> {
  const [cache, discovery, mail, programs, chats] = await Promise.all([
    loadPostingCache().catch(() => ({})),
    getDiscoveredJobs().catch(() => null),
    getJobMail().catch(() => []),
    loadPrograms().catch(() => []),
    loadChats().catch(() => []),
  ]);
  const listing = new Map((discovery?.jobs ?? []).map((j) => [j.url, j]));
  const docs: Doc[] = [];

  const db = openPipeline();
  const records = (() => {
    try {
      return db.list();
    } finally {
      db.close();
    }
  })();
  const sentRecords = records.filter((j) => isSent(j.stage));
  const sentUrls = new Set(sentRecords.map((j) => j.postingUrl));
  const sentKeys = new Set(sentRecords.map((j) => j.jobKey));

  for (const [url, v] of Object.entries(cache)) {
    if (!v?.text) continue;
    const l = listing.get(url);
    const sent = sentUrls.has(url) || (l ? sentKeys.has(jobKey({ company: l.company, title: l.title, url })) : false);
    docs.push({ id: `job:${url}`, kind: "job", title: l?.title ?? `Job posting on ${host(url) || "the web"}`, sub: l?.company || host(url), text: v.text, url, private: false, sent });
  }
  for (const j of records) {
    docs.push({ id: `pipeline:${j.id}`, kind: "pipeline", title: `${j.title}`, sub: `${j.company}, ${j.stage}`, text: [j.description, j.notes].filter(Boolean).join("\n"), url: j.postingUrl, private: true, sent: isSent(j.stage) });
  }

  for (const p of programs) {
    docs.push({ id: `program:${p.id}`, kind: "program", title: `${p.school}: ${p.program}`, sub: p.stage, text: [p.notes, p.deadline ? `Deadline ${p.deadline}` : "", ...p.dates.map((d) => `${d.date} ${d.label}`)].join("\n"), url: p.url || undefined, private: true });
  }
  for (const c of chats) {
    docs.push({ id: `chat:${c.id}`, kind: "chat", title: c.title, sub: "saved chat", text: c.turns.map((t) => `${t.question}\n${t.lines.join("\n")}`).join("\n"), private: true });
  }
  for (const m of mail) {
    if (m.status === "noise") continue;
    docs.push({ id: `mail:${m.id}`, kind: "mail", title: m.subject, sub: m.company, text: m.snippet, url: `https://mail.google.com/mail/u/0/#all/${m.id}`, private: true, sent: m.status === "applied" || m.status === "rejected" });
  }

  const counts = { job: 0, pipeline: 0, program: 0, chat: 0, mail: 0 };
  for (const d of docs) counts[d.kind]++;
  return { index: buildIndex(docs), counts, total: docs.length, hiddenSent: docs.filter((d) => d.sent).length };
}
