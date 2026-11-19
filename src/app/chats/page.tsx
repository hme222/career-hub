import type { Metadata } from "next";
import { Suspense } from "react";
import { connection } from "next/server";
import { SectionHeading } from "@/components/section-heading";
import { loadChats, type Chat } from "@/lib/chats/store";
import { googleConfigured } from "@/lib/dashboard/gmail";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { Transcript } from "../dashboard/ask-box";
import { AskDock } from "../dashboard/ask-dock";
import { removeChatForm } from "./actions";

export const metadata: Metadata = { title: "Saved chats", robots: { index: false, follow: false } };

function group(chats: Chat[], today: string): { label: string; chats: Chat[] }[] {
  const day = (iso: string) => Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${iso.slice(0, 10)}T00:00:00Z`)) / 86_400_000);
  const buckets: [string, (d: number) => boolean][] = [
    ["Today", (d) => d <= 0],
    ["Yesterday", (d) => d === 1],
    ["This week", (d) => d > 1 && d < 7],
    ["Earlier", () => true],
  ];
  const out: { label: string; chats: Chat[] }[] = buckets.map(([label]) => ({ label, chats: [] }));
  for (const c of chats) out[buckets.findIndex(([, f]) => f(day(c.updatedAt)))].chats.push(c);
  return out.filter((g) => g.chats.length);
}

async function ChatsView() {
  await connection();
  if (!(await isOwnerSignedIn())) {
    return (
      <div className="mx-auto max-w-xl px-6 py-24">
        <SectionHeading eyebrow="Private" title="Saved chats" as="h1" />
        <p className="mt-4 text-[var(--muted)]">Owner only. Sign in with the Google account that owns this hub.</p>
        <a href="/api/auth/google" className="btn btn-primary mt-6">{googleConfigured() ? "Sign in with Google" : "Set up Google sign-in"}</a>
      </div>
    );
  }
  const chats = (await loadChats()).toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const today = new Date().toISOString().slice(0, 10);
  const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  return (
    <div className="mx-auto max-w-3xl px-4 py-14 sm:px-8 sm:py-20">
      <SectionHeading eyebrow="Private · stays on this Mac" title="Your saved chats" as="h1" />
      <p className="mt-4 max-w-prose text-lg text-[var(--muted)]">Every question you asked your hub and the answer you got. Open the chat bubble on the dashboard and choose History to continue one.</p>
      <p className="mt-2 text-sm text-[var(--muted)]"><a href="/dashboard" className="underline">Back to the dashboard</a> · {chats.length} chat{chats.length === 1 ? "" : "s"}</p>
      {chats.length ? (
        group(chats, today).map((g) => (
          <section key={g.label} className="mt-10" aria-label={g.label}>
            <h2 className="text-sm font-medium uppercase tracking-wide text-[var(--muted)]">{g.label}</h2>
            <div className="mt-3 grid gap-4">
              {g.chats.map((c) => (
                <details key={c.id} className="glass group rounded-3xl p-1">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-3xl px-5 py-4">
                    <span className="flex min-w-0 items-center gap-3">
                      <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full text-lg" style={{ background: "var(--iri)" }}>{c.turns.some((t) => t.source === "claude") ? "✨" : "🏠"}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{c.title}</span>
                        <span className="block text-xs text-[var(--muted)]">{c.turns.length} question{c.turns.length === 1 ? "" : "s"} · {when(c.updatedAt)}</span>
                      </span>
                    </span>
                    <span aria-hidden className="text-[var(--muted)] transition group-open:rotate-180">▾</span>
                  </summary>
                  <div className="px-5 pb-5 pt-2">
                    <Transcript turns={c.turns.map((t) => ({ question: t.question, lines: t.lines, source: t.source, note: t.note, cost: t.cost, history: [] }))} />
                    <form action={removeChatForm} className="mt-4">
                      <input type="hidden" name="id" value={c.id} />
                      <button className="text-xs text-[var(--muted)] underline">Delete this chat</button>
                    </form>
                  </div>
                </details>
              ))}
            </div>
          </section>
        ))
      ) : (
        <p className="glass mt-10 rounded-3xl p-8 text-center text-[var(--muted)]">No saved chats yet. Ask your hub something from the chat bubble on the dashboard and it will appear here.</p>
      )}
      <AskDock />
    </div>
  );
}

export default function ChatsPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-3xl px-6 py-16 text-sm text-[var(--muted)]">Loading…</div>}>
      <ChatsView />
    </Suspense>
  );
}
