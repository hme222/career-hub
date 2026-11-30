"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { MAX_NOTES_OUTPUT_TOKENS, NOTES_SYSTEM, notesRequestText, summarizeNotes } from "@/lib/ai/summarize-notes";
import { capDeps, estimateCents, withAiBudget } from "@/lib/hosted/cap";
import { field } from "@/lib/hosted/form";
import { usageClient } from "@/lib/hosted/usage-client";
import { MAX_NOTES_CHARS } from "@/lib/stores/types";
import { hostedContext } from "../deps";
import { aiOffMessage, parseJobId, settleCents } from "./action-helpers";

/**
 * Add interview or call notes to one job. The user id comes from the session; the id of the job is the
 * only identifier read from the form, and the store only finds it among that user's own rows. Allow-listed
 * keys: id and notes. The summary goes through withAiBudget, so nothing is sent to Anthropic unless the
 * user's reservation succeeds, and nothing is saved unless the model's reply is valid. With the default
 * caps of 0, AI is off and the notes are not saved.
 */

export type NoteFormState = { status?: "saved"; message?: string } | null;

export async function addNote(_prev: NoteFormState, formData: FormData): Promise<NoteFormState> {
  const { user, stores } = await hostedContext();

  const pipelineId = parseJobId(formData);

  const notes = field(formData, "notes", MAX_NOTES_CHARS);
  if (!notes) return { message: "Write your notes first." };

  const off = aiOffMessage();
  if (off) return { message: off };

  // Only the signed-in user's own job: anything else goes back to the list, and nothing is reserved or sent.
  const job = await stores.pipeline.get(user.id, pipelineId);
  if (!job) redirect("/h/jobs");

  const request = { notes, job: { title: job.title, company: job.company, stage: job.stage } };
  // Sized from the exact (escaped) message that will be sent, plus the system prompt.
  const estimate = estimateCents(NOTES_SYSTEM + notesRequestText(request), MAX_NOTES_OUTPUT_TOKENS);

  const budget = await withAiBudget(() => capDeps(usageClient(), user.id), estimate, async () => {
    const r = await summarizeNotes(request);
    return { result: r, actualCents: settleCents(r, estimate) };
  });
  if (!budget.ok) return { message: budget.message };
  const summary = budget.value;
  if (!summary.ok) return { message: summary.message };

  await stores.notes.add(user.id, pipelineId, { raw: notes, summary: summary.summary, nextFocus: summary.nextFocus });
  revalidatePath(`/h/jobs/${pipelineId}`);
  return { status: "saved" };
}
