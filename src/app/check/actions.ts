"use server";

import path from "node:path";
import { getJobMail } from "@/lib/dashboard/gmail";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { assessPosting, type Assessment } from "@/lib/discovery/check";
import { buildContext } from "@/lib/discovery/context";
import { readPostingDetails } from "@/lib/discovery/postings";
import { openPipeline } from "@/lib/jobs/pipeline";
import { existingPacketSlug } from "@/lib/package/draft-package";
import { jobIdFor } from "@/lib/package/ids";
import { guardPostingText } from "@/lib/security/posting-guard";

/**
 * Owner-only. Reads one posting (a link, or text she pastes) and returns the
 * same two scores as the dashboard plus the recruiter checks. Nothing is sent
 * anywhere: the page is fetched with the guarded reader, and the rest runs on
 * this Mac.
 */

export type CheckState = {
  error?: string;
  result?: Assessment;
  url?: string;
  /** Instruction-shaped or tampering signals found in the pasted text; shown, never followed. */
  guardNotes?: string[];
  /** The posting text as read (cut to 30,000 characters). "Draft my package" sends it back so the job id stays the same. */
  postingText?: string;
  /** A packet for this job is already saved, so drafting again needs a confirm. */
  packageExists?: boolean;
} | null;

const firstLine = (t: string): string =>
  (t.split("\n").map((l) => l.replace(/[#*_>`]/g, "").trim()).find((l) => l.length > 3) ?? "").slice(0, 90);

export async function checkJob(_prev: CheckState, formData: FormData): Promise<CheckState> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
  const input = String(formData.get("posting") ?? "").trim().slice(0, 30_000);
  const titleField = String(formData.get("title") ?? "").trim().slice(0, 140);
  const companyField = String(formData.get("company") ?? "").trim().slice(0, 100);
  if (!input) return { error: "Paste a job link or the posting text first." };

  let text: string;
  let url: string | undefined;
  let detectedTitle: string | undefined;
  let detectedCompany: string | undefined;
  let guardNotes: string[] | undefined;

  const looksLikeLink = /^https?:\/\/\S+$/i.test(input);
  if (looksLikeLink) {
    if (!/^https:\/\//i.test(input)) return { error: "I can only read secure (https) links. Paste the posting text instead." };
    const d = await readPostingDetails(input);
    if (!d) return { error: "I could not read that page. It may be closed, or the site needs JavaScript. Paste the posting text instead." };
    ({ text, title: detectedTitle, company: detectedCompany } = d);
    url = input;
  } else {
    if (input.length < 200) return { error: "That is too short to judge. Paste the whole posting, or a link to it." };
    const verdict = guardPostingText(input);
    text = verdict.text;
    if (verdict.flagged) guardNotes = verdict.findings.map((f) => `${f.kind}: ${f.excerpt}`);
  }

  const title = titleField || detectedTitle || firstLine(text);
  const company = companyField || detectedCompany || "";
  if (!title) return { error: "I could not tell the job title. Type it in the Title box." };

  const db = openPipeline();
  const jobs = (() => {
    try {
      return db.list();
    } finally {
      db.close();
    }
  })();
  const mail = await getJobMail().catch(() => []);
  const today = new Date().toISOString().slice(0, 10);
  const result = assessPosting({ title, company, text, url }, buildContext(jobs, mail, new Map()), today);
  const postingText = text.slice(0, 30_000);
  const packageExists = await existingPacketSlug(path.join(process.cwd(), "application-docs"), jobIdFor(url, postingText)).then((s) => s !== null, () => false);
  return { result, url, guardNotes, postingText, packageExists };
}
