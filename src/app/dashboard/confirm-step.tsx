"use client";

import { useEffect, useRef, useState, useTransition } from "react";

/**
 * A destructive button that asks first, inline: "Remove? Yes / Cancel". No browser confirm().
 * Focus moves to Cancel when it asks (the safe choice) and back to the trigger on Cancel.
 */
export function ConfirmStep({
  label,
  question,
  confirmLabel,
  onConfirm,
  ariaLabel,
  className = "text-xs text-[var(--muted)] underline",
}: {
  label: string;
  question: string;
  confirmLabel: string;
  onConfirm: () => void | Promise<void>;
  /** Names the item, for screen readers, such as "Delete chat: Interview prep". */
  ariaLabel?: string;
  className?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [pending, start] = useTransition();
  const cancel = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const wasAsking = useRef(false);

  useEffect(() => {
    if (asking) cancel.current?.focus();
    else if (wasAsking.current) trigger.current?.focus();
    wasAsking.current = asking;
  }, [asking]);

  if (!asking) {
    return (
      <button ref={trigger} type="button" onClick={() => setAsking(true)} className={className} aria-label={ariaLabel}>
        {label}
      </button>
    );
  }
  return (
    <span role="group" aria-label={question} className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span>{question}</span>
      <button type="button" disabled={pending} onClick={() => start(async () => { await onConfirm(); })} className="font-medium text-red-700 underline">
        {pending ? "Working…" : confirmLabel}
      </button>
      <button ref={cancel} type="button" disabled={pending} onClick={() => setAsking(false)} className="text-[var(--muted)] underline">
        Cancel
      </button>
    </span>
  );
}
