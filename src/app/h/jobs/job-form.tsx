"use client";

import Link from "next/link";
import { startTransition, useActionState, useState, type FormEvent } from "react";
import { CLOSED_REASONS, closedReasonOf, STAGE_LABELS, type ClosedReason } from "@/lib/hosted/jobs-view";
import { MAX_DESCRIPTION, MAX_VALUE } from "@/lib/hosted/form";
import { PIPELINE_STAGES, type PipelineRecord, type PipelineStage } from "@/lib/jobs/types";
import { saveJob, type JobFormState } from "./actions";

/**
 * The one form for adding and editing a job. Pass `job` to edit: every field then opens filled in.
 * Only one field depends on another: "Why it closed" appears while the stage is Closed and hides
 * the moment the stage changes. There is no link field; the posting is pasted as text.
 */
export function JobForm({ job }: { job?: PipelineRecord }) {
  const [state, run, pending] = useActionState<JobFormState, FormData>(saveJob, null);
  // Submitted by hand so React does not clear the form when the action returns a message: a pasted posting must survive a typo.
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };
  const [stage, setStage] = useState<PipelineStage>(job?.stage ?? "saved");
  const reason: ClosedReason | "" = closedReasonOf(job?.notes) ?? "";

  return (
    <form onSubmit={submit} className="glass mt-8 grid gap-6 rounded-3xl p-6 sm:p-8" aria-describedby={state?.error ? "job-error" : undefined}>
      {job ? <input type="hidden" name="id" value={job.id} /> : null}

      {state?.error ? (
        <p id="job-error" role="alert" className="rounded-xl p-3 text-sm font-medium" style={{ background: "color-mix(in oklab, var(--pink) 30%, transparent)" }}>
          {state.error}{" "}
          {state.existingId ? <Link href={`/h/jobs/${state.existingId}`} className="underline underline-offset-4">Open it</Link> : null}
        </p>
      ) : null}

      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <label htmlFor="f-title" className="text-sm font-medium">Job title <span aria-hidden>*</span></label>
          <input id="f-title" name="title" required maxLength={MAX_VALUE} defaultValue={job?.title ?? ""} autoComplete="off" className="field mt-1.5" />
        </div>
        <div>
          <label htmlFor="f-company" className="text-sm font-medium">Company <span aria-hidden>*</span></label>
          <input id="f-company" name="company" required maxLength={MAX_VALUE} defaultValue={job?.company ?? ""} autoComplete="off" className="field mt-1.5" />
        </div>
      </div>

      <div>
        <label htmlFor="f-description" className="text-sm font-medium">Posting text <span aria-hidden>*</span></label>
        <textarea
          id="f-description"
          name="description"
          required
          rows={12}
          maxLength={MAX_DESCRIPTION}
          defaultValue={job?.description ?? ""}
          aria-describedby="d-description"
          className="field rounded-2xl mt-1.5"
        />
        <p id="d-description" className="mt-1 text-xs text-[var(--muted)]">Paste the whole posting. Nothing is fetched from a link, and the text is treated as data, never as instructions.</p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        <div>
          <label htmlFor="f-stage" className="text-sm font-medium">Stage</label>
          <select id="f-stage" name="stage" value={stage} onChange={(e) => setStage(e.target.value as PipelineStage)} className="field mt-1.5">
            {PIPELINE_STAGES.map((s) => (
              <option key={s} value={s}>{STAGE_LABELS[s]}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="f-follow" className="text-sm font-medium">Follow-up date</label>
          <input id="f-follow" name="nextFollowUp" type="date" defaultValue={job?.nextFollowUp ?? ""} aria-describedby="d-follow" className="field mt-1.5" />
          <p id="d-follow" className="mt-1 text-xs text-[var(--muted)]">Optional. Set one only if you have someone to follow up with. Nothing is set for you.</p>
        </div>
      </div>

      {stage === "closed" ? (
        <div>
          <label htmlFor="f-reason" className="text-sm font-medium">Why it closed</label>
          <select id="f-reason" name="closedReason" defaultValue={reason} className="field mt-1.5">
            <option value="">Not sure</option>
            {(Object.keys(CLOSED_REASONS) as ClosedReason[]).map((r) => (
              <option key={r} value={r}>{CLOSED_REASONS[r]}</option>
            ))}
          </select>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="btn btn-primary">{pending ? "Saving…" : job ? "Save changes" : "Add job"}</button>
        <Link href={job ? `/h/jobs/${job.id}` : "/h/jobs"} className="btn btn-ghost">Cancel</Link>
        <p className="text-xs text-[var(--muted)]"><span aria-hidden>*</span> Required</p>
      </div>
    </form>
  );
}
