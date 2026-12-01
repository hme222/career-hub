"use client";

import { createContext, useContext, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { STAGE_LABELS, type ClosedReason } from "@/lib/hosted/jobs-view";
import type { PipelineStage } from "@/lib/jobs/types";
import { changeJobStage } from "./actions";
import type { Undone } from "./stage-sync";

/**
 * "Moved <title> to <stage> · Undo", for the whole page. A stage change can move a job to another list,
 * which remounts its row and would lose a row-level Undo. This provider sits above the lists, so its state
 * survives the background refresh (router.refresh keeps client state for components that stay in place).
 * The notice stays for NOTICE_MS, and a newer change replaces it.
 */

export const NOTICE_MS = 10_000;

export type StageNotice = { id: number; title: string; stage: PipelineStage; previous: PipelineStage; previousReason?: ClosedReason };

/** The notice times out only when nothing is in flight and nothing failed; an Undo error stays until dismissed. */
export const noticeExpires = (s: { pending: boolean; error: boolean }): boolean => !s.pending && !s.error;

export const noticeText = (n: StageNotice): string => `Moved ${n.title} to ${STAGE_LABELS[n.stage]}.`;

/** What Undo posts to changeJobStage: the previous stage, plus its closed reason when going back to Closed. */
export function undoForm(n: StageNotice): FormData {
  const fd = new FormData();
  fd.set("id", String(n.id));
  fd.set("stage", n.previous);
  if (n.previous === "closed" && n.previousReason) fd.set("closedReason", n.previousReason);
  return fd;
}

const Ctx = createContext<{ show: (n: StageNotice) => void; undone: Undone } | null>(null);

/** Null outside the dashboard's provider; the stage control then keeps its own row-level Undo. */
export const useStageNotice = () => useContext(Ctx);

export function StageNoticeProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [notice, setNotice] = useState<(StageNotice & { at: number }) | null>(null);
  const [error, setError] = useState(false);
  // The last undo that saved, so the row's select can follow it even before the page refresh lands.
  const [undone, setUndone] = useState<Undone>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!notice || !noticeExpires({ pending, error })) return;
    const t = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice, pending, error]);

  const undo = (n: StageNotice) =>
    start(async () => {
      try {
        await changeJobStage(undoForm(n));
        setUndone((u) => ({ id: n.id, stage: n.previous, n: (u?.n ?? 0) + 1 }));
        setNotice(null);
        setError(false);
        router.refresh();
      } catch {
        setError(true);
      }
    });

  return (
    <Ctx.Provider value={{ show: (n) => { setError(false); setNotice({ ...n, at: Date.now() }); }, undone }}>
      {children}
      <div role="status" aria-live="polite" className="fixed bottom-4 left-4 z-40 max-w-[min(26rem,calc(100vw-12rem))] sm:bottom-6 sm:left-6">
        {notice ? (
          <p className="glass flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl px-4 py-3 text-sm shadow-lg" style={{ background: "color-mix(in oklab, var(--background) 92%, transparent)" }}>
            <span>{pending ? "Undoing…" : error ? "Undo did not save. Try again." : noticeText(notice)}</span>
            <button
              type="button"
              disabled={pending}
              onClick={() => undo(notice)}
              className="font-medium underline"
              aria-label={`Undo: move ${notice.title} back to ${STAGE_LABELS[notice.previous]}`}
            >
              {error ? "Try again" : "Undo"}
            </button>
            {error ? (
              <button type="button" onClick={() => { setNotice(null); setError(false); }} className="text-[var(--muted)] underline">
                Dismiss
              </button>
            ) : null}
          </p>
        ) : null}
      </div>
    </Ctx.Provider>
  );
}
