"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import type { ChatSummary } from "@/lib/chats/store";
import { deleteChatAction, listChatsAction, openChatAction } from "./ask-actions";
import { AskBox, type Turn } from "./ask-box";
import { ConfirmStep } from "./confirm-step";

function ago(iso: string): string {
  const mins = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 60 * 24) return `${Math.round(mins / 60)} h ago`;
  const days = Math.round(mins / 1440);
  return days === 1 ? "yesterday" : days < 30 ? `${days} days ago` : new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** The "Ask your hub" helper as a chat-style button in the bottom-right corner, with your saved chats one tab away. */
export function AskDock() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"chat" | "history">("chat");
  const [chats, setChats] = useState<ChatSummary[] | null>(null);
  const [loaded, setLoaded] = useState<{ key: number; turns: Turn[] }>({ key: 0, turns: [] });
  const [busy, startTransition] = useTransition();
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open || tab !== "chat") return;
    panel.current?.querySelector<HTMLInputElement>("input[name=question]")?.focus();
  }, [open, tab, loaded.key]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const showHistory = () => {
    setTab("history");
    startTransition(async () => setChats(await listChatsAction().catch(() => [])));
  };
  const openChat = (id: string) =>
    startTransition(async () => {
      const turns = await openChatAction(id);
      setLoaded((l) => ({ key: l.key + 1, turns }));
      setTab("chat");
    });
  const remove = async (id: string) => {
    await deleteChatAction(id);
    setChats(await listChatsAction().catch(() => []));
  };

  const tabClass = (on: boolean) => `rounded-full px-3 py-1 text-xs font-medium transition ${on ? "bg-[var(--badge-lilac-bg)] text-[var(--badge-lilac-fg)]" : "text-[var(--muted)] hover:bg-foreground/5"}`;

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open ? (
        <div
          ref={panel}
          id="ask-panel"
          role="dialog"
          aria-label="Ask your hub"
          className="glass flex max-h-[85vh] w-[min(30rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-[1.75rem] shadow-2xl"
          style={{ background: "color-mix(in oklab, var(--background) 90%, transparent)" }}
        >
          <div className="p-5 pb-3" style={{ backgroundImage: "linear-gradient(135deg, color-mix(in oklab, var(--pink) 30%, transparent), color-mix(in oklab, var(--sky) 26%, transparent) 60%, color-mix(in oklab, var(--mint) 24%, transparent))" }}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span aria-hidden className="grid size-10 place-items-center rounded-full text-lg" style={{ background: "var(--iri)" }}>💬</span>
                <div>
                  <h2 className="font-display text-lg font-medium leading-tight">Ask your hub</h2>
                  <p className="text-xs text-[var(--muted)]">Answers from your own data. Chats are saved on this Mac.</p>
                </div>
              </div>
              <button type="button" onClick={() => { setOpen(false); button.current?.focus(); }} className="btn btn-ghost !px-3 !py-1 text-xs" aria-label="Close">Close</button>
            </div>
            <div className="mt-3 flex items-center gap-1" role="tablist" aria-label="Chat or history">
              <button role="tab" aria-selected={tab === "chat"} className={tabClass(tab === "chat")} onClick={() => setTab("chat")}>Chat</button>
              <button role="tab" aria-selected={tab === "history"} className={tabClass(tab === "history")} onClick={showHistory}>History</button>
              <button className="ml-auto rounded-full px-3 py-1 text-xs text-[var(--muted)] hover:bg-foreground/5" onClick={() => { setLoaded((l) => ({ key: l.key + 1, turns: [] })); setTab("chat"); }}>+ New chat</button>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-5 pt-4 text-sm">
            {tab === "chat" ? (
              <AskBox key={loaded.key} initialThread={loaded.turns} />
            ) : (
              <div>
                {chats === null || (busy && !chats.length) ? (
                  <p className="text-[var(--muted)]">Loading your chats…</p>
                ) : chats.length ? (
                  <ul className="grid gap-2">
                    {chats.map((c) => (
                      <li key={c.id} className="flex items-start gap-2 rounded-2xl bg-[var(--glass)] p-3">
                        <button className="min-w-0 flex-1 text-left" onClick={() => openChat(c.id)}>
                          <span className="block truncate font-medium">{c.title}</span>
                          <span className="text-xs text-[var(--muted)]">{c.count} question{c.count === 1 ? "" : "s"} · {ago(c.updatedAt)} · {c.claude ? "Claude" : "On this Mac"}</span>
                        </button>
                        <ConfirmStep label="Delete" ariaLabel={`Delete chat: ${c.title}`} question="Delete this chat? This cannot be undone." confirmLabel="Yes, delete" onConfirm={() => remove(c.id)} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[var(--muted)]">No saved chats yet. Ask something and it will be kept here.</p>
                )}
                <p className="mt-4 text-xs"><a href="/chats" className="underline">Read all chats on one page</a></p>
              </div>
            )}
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
