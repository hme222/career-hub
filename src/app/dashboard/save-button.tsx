"use client";

import { useActionState } from "react";
import { addToPipeline, type SaveResult } from "./actions";

/** Saves a job to the pipeline and says what happened, so the click never looks like it did nothing. */
export function SaveButton({
  job,
}: {
  job: { title: string; company: string; url: string; source: string; emailDate: string };
}) {
  const [result, action, pending] = useActionState<SaveResult | null, FormData>(async (_prev, fd) => addToPipeline(fd), null);
  const done = result?.ok === true;
  return (
    <form action={action} className="inline-flex flex-col items-start gap-1">
      <input type="hidden" name="title" value={job.title} />
      <input type="hidden" name="company" value={job.company} />
      <input type="hidden" name="url" value={job.url} />
      <input type="hidden" name="source" value={job.source} />
      <input type="hidden" name="date" value={job.emailDate} />
      <button
        className={done ? "badge badge-mint !px-3 !py-1.5 text-xs" : "btn btn-ghost !px-3 !py-1 text-xs"}
        disabled={pending || done}
        aria-label={`Save ${job.title} to pipeline`}
      >
        {pending ? "Saving…" : done ? "✓ Saved to your pipeline" : "+ Save to pipeline"}
      </button>
      <span aria-live="polite" className="text-xs text-[var(--muted)]">
        {result ? result.message : ""}
      </span>
    </form>
  );
}
