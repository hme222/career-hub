"use server";

import { revalidatePath } from "next/cache";
import { dismissThread, undoDismiss } from "@/lib/dashboard/dismissed";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { BOARD_SOURCE, COMPANY_SOURCE } from "@/lib/discovery/parse";
import { closedReasonOf, type ClosedReason } from "@/lib/hosted/jobs-view";
import { openPipeline } from "@/lib/jobs/pipeline";
import { isClosedReason, isPipelineStage, stageChange } from "@/lib/jobs/stage-change";
import type { PipelineStage } from "@/lib/jobs/types";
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
      // Only the board and company careers pages state when a role was posted. An alert or newsletter date is the email date, so it is not stored as one.
      ...((source === BOARD_SOURCE || source === COMPANY_SOURCE) && /^\d{4}-\d{2}-\d{2}$/.test(date) ? { postedOn: date } : {}),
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

export type StageResult = { stage: PipelineStage; previous: PipelineStage; previousReason?: ClosedReason };

/**
 * Changes one job's stage from the dashboard (owner only). Reads only `id`, `stage` and, for Closed,
 * `closedReason`; anything else posted is ignored. Moving to Applied lets the pipeline fill in the applied
 * date and follow-up. Returns the previous stage (and closed reason) so the row can offer Undo. Like Done,
 * no revalidatePath: the row confirms at once and the page refreshes in the background.
 */
export async function changeJobStage(formData: FormData): Promise<StageResult> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
  const id = Number(formData.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Unknown job.");
  const stage = formData.get("stage");
  if (!isPipelineStage(stage)) throw new Error("Unknown stage.");
  const rawReason = formData.get("closedReason");
  const reason = stage === "closed" && rawReason ? rawReason : undefined;
  if (reason !== undefined && !isClosedReason(reason)) throw new Error("Unknown closed reason.");

  const db = openPipeline();
  try {
    const job = db.list().find((j) => j.id === id);
    if (!job) throw new Error("Unknown job.");
    db.update(id, stageChange(job, stage, reason));
    return { stage, previous: job.stage, previousReason: job.stage === "closed" ? closedReasonOf(job.notes?.split("\n")[0]) : undefined };
  } finally {
    db.close();
  }
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Records, changes or removes the date a person first wrote back about one application (owner only).
 * Reads only `id` and `repliedOn`; an empty `repliedOn` removes the date. The date is a fact the owner states:
 * it must be a real day, not in the future, and not before the application was sent. A job that was never sent
 * cannot have a reply date.
 */
export async function setReplyDate(formData: FormData): Promise<{ repliedOn: string | null }> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
  const id = Number(formData.get("id"));
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Unknown job.");
  const raw = String(formData.get("repliedOn") ?? "").trim();
  if (raw && (!ISO_DAY.test(raw) || Number.isNaN(Date.parse(`${raw}T00:00:00Z`)) || new Date(`${raw}T00:00:00Z`).toISOString().slice(0, 10) !== raw)) {
    throw new Error("Unknown date.");
  }

  const db = openPipeline();
  try {
    const job = db.list().find((j) => j.id === id);
    if (!job) throw new Error("Unknown job.");
    if (raw) {
      if (!job.appliedOn && !["applied", "replied", "interview", "offer"].includes(job.stage)) throw new Error("This job was not applied to.");
      if (raw > new Date().toISOString().slice(0, 10)) throw new Error("That date is in the future.");
      if (job.appliedOn && raw < job.appliedOn) throw new Error("That date is before you applied.");
    }
    const saved = db.update(id, { repliedOn: raw || undefined });
    return { repliedOn: saved.repliedOn ?? null };
  } finally {
    db.close();
  }
}
