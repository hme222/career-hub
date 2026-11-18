"use server";

import { revalidatePath } from "next/cache";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { openPipeline } from "@/lib/jobs/pipeline";
import { isSent } from "@/lib/packets/status";

/**
 * "I applied" for a packet: records in your own pipeline that you sent the
 * application. It sends nothing anywhere. Owner only, because Server Actions
 * can be posted to directly.
 */

export type MarkResult = { ok: boolean; message: string } | null;

export async function markApplied(_prev: MarkResult, fd: FormData): Promise<MarkResult> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
  const id = Number(fd.get("id"));
  const date = String(fd.get("date") ?? "");
  const today = new Date().toISOString().slice(0, 10);
  if (!Number.isInteger(id) || id <= 0) return { ok: false, message: "This packet is not linked to a job in your pipeline." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) return { ok: false, message: "Pick the day you applied. It cannot be in the future." };
  const db = openPipeline();
  try {
    const job = db.list().find((j) => j.id === id);
    if (!job) return { ok: false, message: "That job is not in your pipeline." };
    if (isSent(job.stage)) return { ok: true, message: "Already marked as applied." };
    db.update(id, { stage: "applied", appliedOn: date });
  } finally {
    db.close();
  }
  revalidatePath("/packets");
  revalidatePath("/dashboard");
  return { ok: true, message: "Marked as applied." };
}
