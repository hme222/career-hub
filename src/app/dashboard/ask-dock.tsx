"use client";

import { useEffect, useRef, useState } from "react";
import { AskBox } from "./ask-box";

/** The "Ask your hub" helper as a chat-style button in the bottom-right corner, like most sites. */
export function AskDock() {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLInputElement>("input[name=question]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open ? (
        <div
          ref={panel}
          id="ask-panel"
          role="dialog"
          aria-label="Ask your hub"
          className="glass max-h-[70vh] w-[min(26rem,calc(100vw-2rem))] overflow-y-auto rounded-3xl p-5 shadow-2xl"
          style={{ background: "color-mix(in oklab, var(--background) 88%, transparent)" }}
        >
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-medium">
                <span aria-hidden className="mr-1">💬</span>Ask your hub
              </h2>
              <p className="text-xs text-[var(--muted)]">Short answers about your search, from your own data on this Mac.</p>
            </div>
            <button type="button" onClick={() => { setOpen(false); button.current?.focus(); }} className="btn btn-ghost !px-3 !py-1 text-xs" aria-label="Close">
              Close
            </button>
          </div>
          <div className="text-sm">
            <AskBox />
          </div>
        </div>
      ) : null}
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="ask-panel"
        className="btn btn-primary shadow-lg"
      >
        <span aria-hidden>💬</span>
        {open ? "Hide" : "Ask your hub"}
      </button>
    </div>
  );
}
