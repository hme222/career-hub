"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { field, MAX_DESCRIPTION } from "@/lib/hosted/form";
import { CLOSED_REASONS, closedReasonNote, closedReasonOf, isStage, type ClosedReason } from "@/lib/hosted/jobs-view";
import type { PipelineInput } from "@/lib/jobs/pipeline";
import { guardPostingText } from "@/lib/security/posting-guard";
import { hostedContext } from "../deps";

/**
 * Add or edit one job from pasted text. There is no link field and nothing is fetched: the
 * friend pastes the title, company and posting text. The user id comes from the session; the id
 * of the job being edited is the only identifier read from the form, and the store only finds it
 * among that user's own rows. Allow-listed keys: id, title, company, description, stage,
 * closedReason, nextFollowUp. Anything else posted is ignored.
 */

export type JobFormState = { error?: string; existingId?: number } | null;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isRealDate = (s: string) => ISO_DATE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

export async function saveJob(_prev: JobFormState, formData: FormData): Promise<JobFormState> {
  const { user, stores } = await hostedContext();

  const rawId = field(formData, "id");
  let id: number | undefined;
  if (rawId !== undefined) {
    if (!/^\d{1,15}$/.test(rawId) || Number(rawId) <= 0) throw new Error("Value for id is not valid.");
    id = Number(rawId);
  }

  const title = field(formData, "title");
  const company = field(formData, "company");
  const rawDescription = field(formData, "description", MAX_DESCRIPTION);
  const stage = field(formData, "stage");
  const reason = field(formData, "closedReason");
  const nextFollowUp = field(formData, "nextFollowUp");

  if (!title) return { error: "Add the job title." };
  if (!company) return { error: "Add the company." };
  if (!rawDescription) return { error: "Paste the posting text." };
  if (stage !== undefined && !isStage(stage)) throw new Error("Value for stage is not allowed.");
  if (reason && !Object.hasOwn(CLOSED_REASONS, reason)) throw new Error("Value for closedReason is not allowed.");
  if (nextFollowUp && !isRealDate(nextFollowUp)) return { error: "Use a real date for the follow-up (year-month-day)." };

  // Posting text is data. Invisible characters are stripped; instruction-shaped lines are shown on the job page, never followed.
  const description = guardPostingText(rawDescription).text;
  const closing = stage === "closed";
  // The closed reason is kept as one line in notes, and only while the job is closed.
  const closedNote = closing && reason ? closedReasonNote(reason as ClosedReason) : undefined;

  if (id === undefined) {
    // The same company and title is the same posting: the store would keep the first one and drop this text.
    const dup = await stores.pipeline.findByKey(user.id, { company, title });
    if (dup) return { error: "You already saved this role at this company.", existingId: dup.id };
    const input: PipelineInput = {
      title,
      company,
      employerDomain: "",
      postingUrl: "",
      description,
      source: "manual",
      stage: stage && isStage(stage) ? stage : "saved",
      nextFollowUp: nextFollowUp || undefined,
      notes: closedNote,
    };
    const saved = await stores.pipeline.add(user.id, input);
    revalidatePath("/h/jobs");
    revalidatePath("/h");
    redirect(`/h/jobs/${saved.id}`);
  }

  const current = await stores.pipeline.get(user.id, id);
  if (!current) redirect("/h/jobs");
  const patch: Partial<PipelineInput> = { title, company, description };
  // The form always resends the stage; only send it when it changed, so an unchanged Applied job does not re-arm its follow-up.
  if (stage !== undefined && stage !== current.stage) patch.stage = stage as PipelineInput["stage"];
  if (nextFollowUp !== undefined) patch.nextFollowUp = nextFollowUp || undefined;
  // Keep the closed reason in step with the stage; leave other notes alone.
  const effectiveStage = patch.stage ?? current.stage;
  if (effectiveStage === "closed") {
    if (reason !== undefined) patch.notes = closedNote;
  } else if (closedReasonOf(current.notes)) {
    patch.notes = undefined;
  }
  await stores.pipeline.update(user.id, id, patch);
  revalidatePath("/h/jobs");
  revalidatePath(`/h/jobs/${id}`);
  revalidatePath("/h");
  redirect(`/h/jobs/${id}`);
}
