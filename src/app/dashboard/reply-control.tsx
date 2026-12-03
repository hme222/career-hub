"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setReplyDate } from "./actions";

/**
 * Records the day a person wrote back about an application, for jobs that are already closed. The reply rate can
 * only count a closed job when this date is on record, and only the owner knows it. Saving confirms at once and
 * refreshes the dashboard in the background, like the stage control.
 */
export function ReplyControl({ id, title, repliedOn, appliedOn, today }: { id: number; title: string; repliedOn?: string; appliedOn?: string; today: string }) {
  const router = useRouter();
  const uid = useId();
  const [saved, setSaved] = useState<string | null>(repliedOn ?? null);
  const [draft, setDraft] = useState("");
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (refresh) router.refresh();
  }, [refresh, router]);

  const save = (value: string) =>
    start(async () => {
      const fd = new FormData();
      fd.set("id", String(id));
      fd.set("repliedOn", value);
      try {
        const r = await setReplyDate(fd);
        setSaved(r.repliedOn);
        setDraft("");
        setMessage(r.repliedOn ? `Saved: a person replied on ${r.repliedOn}.` : "Reply date removed.");
        setRefresh((n) => n + 1);
      } catch {
        setMessage("That did not save. Check the date and try again.");
      }
    });

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs">
      {saved ? (
        <>
          <span>A person replied on {saved}.</span>
          <button type="button" disabled={pending} onClick={() => save("")} className="text-[var(--muted)] hover:underline" aria-label={`Remove the reply date for ${title}`}>
            Remove
          </button>
        </>
      ) : (
        <>
          <label htmlFor={`${uid}-replied`} className="text-[var(--muted)]">Did a person write back? Date</label>
          <input
            id={`${uid}-replied`}
            type="date"
            value={draft}
            min={appliedOn}
            max={today}
            disabled={pending}
            onChange={(e) => setDraft(e.target.value)}
            className="field !w-auto !py-1 !px-2 text-xs"
          />
          <button type="button" disabled={pending || !draft} onClick={() => save(draft)} className="btn btn-ghost !px-3 !py-1 text-xs" aria-label={`Save the reply date for ${title}`}>
            Save
          </button>
        </>
      )}
      <span aria-live="polite" className="text-[var(--muted)]">{pending ? "Saving…" : message}</span>
    </div>
  );
}
