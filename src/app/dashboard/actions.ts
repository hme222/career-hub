"use server";

import { revalidatePath } from "next/cache";
import { dismissThread, undoDismiss } from "@/lib/dashboard/dismissed";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { openPipeline } from "@/lib/jobs/pipeline";
import { KNOWN_ATS_HOSTS } from "@/lib/security/domain";

/**
 * Saves a discovered listing to the pipeline as "saved". Server Actions are
 * reachable by direct POST, so the owner session is checked here. Listing text
 * came from a stranger's email: it is stored as data, length-capped, and the
 * employer domain stays empty when the link only points at a job-board host.
 */

const MAX = 300;

function text(fd: FormData, key: string): string {
  const v = String(fd.get(key) ?? "").trim();
  if (!v || v.length > MAX) throw new Error(`Missing or too long: ${key}.`);
  return v;
}

function employerHost(url: string): string {
  const host = new URL(url).hostname.replace(/^www\./, "");
  const ats = KNOWN_ATS_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
  return ats || host.endsWith("wellfound.com") || host.endsWith("substack.com") ? "" : host;
}

export type SaveResult = { ok: boolean; message: string };

export async function addToPipeline(formData: FormData): Promise<SaveResult> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
  const title = text(formData, "title");
  const company = String(formData.get("company") ?? "").trim().slice(0, MAX) || "Company not listed";
  const url = text(formData, "url");
  if (!/^https?:\/\//i.test(url)) return { ok: false, message: "The posting link must start with http or https." };
  const source = text(formData, "source");
  const date = text(formData, "date").slice(0, 10);

  const db = openPipeline();
  try {
    if (db.findByKey({ company, title, url })) return { ok: true, message: "Already in your pipeline." };
    db.add({
      title,
      company,
      employerDomain: employerHost(url),
      postingUrl: url,
      source: "alert",
      stage: "saved",
      notes: `Saved from ${source}${date ? ` (${date})` : ""}. Not applied. Employer domain not confirmed.`,
    });
  } finally {
    db.close();
  }
  revalidatePath("/dashboard");
  return { ok: true, message: "Saved. It is in the Your jobs list on the dashboard as Saved, not applied." };
}

/**
 * Marks a job email Done so it leaves "Needs an answer" until the company
 * writes again. Saved only on this Mac; nothing changes in Gmail. The store
 * refuses any id that is not a Gmail thread id. No revalidatePath here: a
 * dashboard render reads Gmail and takes up to a minute, so the button
 * confirms at once and refreshes the page in the background instead.
 */
export async function markMailDone(formData: FormData): Promise<void> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
  await dismissThread(String(formData.get("threadId") ?? ""), String(formData.get("seenAt") ?? ""), new Date());
}

export async function undoMailDone(formData: FormData): Promise<void> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
  await undoDismiss(String(formData.get("threadId") ?? ""));
}
