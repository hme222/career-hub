"use client";

import { useActionState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { markMailDone, undoMailDone } from "./actions";

type State = "saved" | "error" | null;

/**
 * Marks a job email Done (or undoes it). Saved on this Mac only; nothing
 * changes in Gmail. It confirms as soon as the save lands, then refreshes the
 * dashboard in the background, because a full render reads Gmail and is slow.
 */
export function DoneButton({ threadId, seenAt, label, undo = false }: { threadId: string; seenAt?: string; label: string; undo?: boolean }) {
  const router = useRouter();
  const [state, action, pending] = useActionState<State, FormData>(async (_prev, fd) => {
    try {
      await (undo ? undoMailDone(fd) : markMailDone(fd));
      return "saved";
    } catch {
      return "error";
    }
  }, null);
  const saved = state === "saved";
  // Refresh after the confirmation shows, not inside the action: a refresh
  // started there keeps the button pending until the slow render finishes.
  useEffect(() => {
    if (saved) router.refresh();
  }, [saved, router]);
  return (
    <form action={action} className="inline-flex items-center gap-2">
      <input type="hidden" name="threadId" value={threadId} />
      {undo ? null : <input type="hidden" name="seenAt" value={seenAt ?? ""} />}
      <button
        className={saved ? "badge badge-mint !px-3 !py-1.5 text-xs" : "btn btn-ghost !px-3 !py-1 text-xs"}
        disabled={pending || saved}
        aria-label={undo ? `Undo done for ${label}` : `Mark ${label} done`}
      >
        {pending ? "Saving…" : saved ? (undo ? "✓ Back in your list" : "✓ Marked done") : undo ? "Undo" : "Done"}
      </button>
      <span aria-live="polite" className="text-xs text-[var(--muted)]">
        {state === "error" ? "That did not save. Try again." : ""}
      </span>
    </form>
  );
}
