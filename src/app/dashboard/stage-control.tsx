"use client";

import { useEffect, useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CLOSED_REASONS, STAGE_LABELS, type ClosedReason } from "@/lib/hosted/jobs-view";
import { PIPELINE_STAGES, type PipelineStage } from "@/lib/jobs/types";
import { changeJobStage, type StageResult } from "./actions";
import { useStageNotice } from "./stage-notice";
import { syncStage } from "./stage-sync";

/**
 * Changes a job's stage from its dashboard row. Picking a stage saves at once; picking Closed first asks why
 * (optional). On the dashboard the page-level notice says what moved and offers Undo, because the row may move to
 * another list and remount; elsewhere the row offers Undo itself. Like Done, it refreshes the page in the
 * background, because a full dashboard render reads Gmail and is slow.
 */
export function StageControl({ id, stage, title }: { id: number; stage: PipelineStage; title: string }) {
  const router = useRouter();
  const uid = useId();
  const notice = useStageNotice();
  // The select follows a refreshed stage and an Undo from the page notice, even one that lands before the refresh.
  const [sync, setSync] = useState(() => ({ current: stage, shown: stage, undoSeen: notice?.undone?.n ?? 0 }));
  const synced = syncStage(sync, { id, prop: stage, undone: notice?.undone ?? null });
  if (synced !== sync) setSync(synced);
  const current = synced.current;
  const setCurrent = (to: PipelineStage) => setSync((s) => ({ ...s, current: to }));
  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState<ClosedReason | "">("");
  const [last, setLast] = useState<StageResult | null>(null);
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (refresh) router.refresh();
  }, [refresh, router]);

  const save = (to: PipelineStage, why?: ClosedReason | "", undo = false) =>
    start(async () => {
      const fd = new FormData();
      fd.set("id", String(id));
      fd.set("stage", to);
      if (to === "closed" && why) fd.set("closedReason", why);
      try {
        const r = await changeJobStage(fd);
        setCurrent(r.stage);
        if (notice && !undo) {
          notice.show({ id, title, stage: r.stage, previous: r.previous, previousReason: r.previousReason });
          setLast(null);
        } else setLast(undo ? null : r);
        setClosing(false);
        setError(false);
        setRefresh((n) => n + 1);
      } catch {
        setError(true);
      }
    });

  return (
    <div className="flex shrink-0 flex-col items-end gap-1.5 text-xs">
      <label htmlFor={`${uid}-stage`} className="sr-only">Stage for {title}</label>
      <select
        id={`${uid}-stage`}
        value={closing ? "closed" : current}
        disabled={pending}
        onChange={(e) => {
          const to = e.target.value as PipelineStage;
          if (to === current) return setClosing(false);
          if (to === "closed") return setClosing(true);
          save(to);
        }}
        className="field !w-auto !py-1 !pl-3 !pr-8 text-xs"
      >
        {PIPELINE_STAGES.map((s) => (
          <option key={s} value={s}>{STAGE_LABELS[s]}</option>
        ))}
      </select>
      {closing ? (
        <span className="flex flex-wrap items-center justify-end gap-2">
          <label htmlFor={`${uid}-why`} className="text-[var(--muted)]">Why it closed</label>
          <select id={`${uid}-why`} value={reason} onChange={(e) => setReason(e.target.value as ClosedReason | "")} className="field !w-auto !py-1 !pl-3 !pr-8 text-xs">
            <option value="">Not sure</option>
            {(Object.keys(CLOSED_REASONS) as ClosedReason[]).map((r) => (
              <option key={r} value={r}>{CLOSED_REASONS[r]}</option>
            ))}
          </select>
          <button type="button" disabled={pending} onClick={() => save("closed", reason)} className="btn btn-ghost !px-3 !py-1 text-xs">Close it</button>
          <button type="button" disabled={pending} onClick={() => setClosing(false)} className="text-[var(--muted)] hover:underline">Cancel</button>
        </span>
      ) : null}
      <span aria-live="polite" className="flex items-center gap-2 text-[var(--muted)]">
        {pending ? "Saving…" : error ? "That did not save. Try again." : last ? (
          <>
            Moved to {STAGE_LABELS[last.stage]}.
            <button type="button" onClick={() => save(last.previous, last.previousReason ?? "", true)} className="font-medium text-[var(--foreground)] hover:underline" aria-label={`Undo: move ${title} back to ${STAGE_LABELS[last.previous]}`}>
              Undo
            </button>
          </>
        ) : null}
      </span>
    </div>
  );
}
