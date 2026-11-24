import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { SectionHeading } from "@/components/section-heading";
import { AI_OFF_MESSAGE } from "@/lib/hosted/chat-copy";
import { capConfig } from "@/lib/hosted/cap";
import { hostedContext } from "../deps";
import { Loading } from "../ui";
import { ChatForm } from "./chat-form";

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: "UTC" });

async function ChatView({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection(); // request-time page: the session decides what it shows
  const raw = (await searchParams).chat;
  const requested = Array.isArray(raw) ? raw[0] : raw;
  const { user, stores } = await hostedContext();
  const [chats, chat] = await Promise.all([stores.chats.list(user.id), requested ? stores.chats.get(user.id, requested) : Promise.resolve(null)]);
  const caps = capConfig();
  const aiOn = caps.perUserCents > 0 && caps.ceilingCents > 0;

  return (
    <>
      {aiOn ? (
        <ChatForm chatId={chat?.id} />
      ) : (
        <div role="status" className="glass mt-8 rounded-3xl p-6 sm:p-8">
          <p className="font-display text-xl font-medium">{AI_OFF_MESSAGE}</p>
          <p className="mt-2 text-sm text-[var(--muted)]">Your profile, jobs and fit checks do not need it.</p>
        </div>
      )}

      {chat ? (
        <section aria-labelledby="chat-h" className="mt-10">
          <h2 id="chat-h" className="font-display text-2xl font-medium">{chat.title}</h2>
          <ol className="mt-4 grid gap-4">
            {chat.turns.map((t, i) => (
              <li key={i} className="glass rounded-3xl p-5">
                <p className="font-medium"><span className="sr-only">You asked: </span>{t.question}</p>
                <div className="mt-3 grid gap-1.5 text-sm">
                  <p className="sr-only">Answer:</p>
                  {t.lines.map((l, j) => (l.trim() ? <p key={j}>{l}</p> : <br key={j} />))}
                </div>
                <p className="mt-3 text-xs text-[var(--muted)]">{when(t.at)} UTC{t.cost ? ` · ${t.cost}` : ""}</p>
              </li>
            ))}
          </ol>
        </section>
      ) : requested ? (
        <p className="mt-8 text-sm text-[var(--muted)]">That chat was not found. <Link href="/h/chat" className="underline underline-offset-4">Start a new one</Link>.</p>
      ) : null}

      {chats.length ? (
        <section aria-labelledby="past-h" className="mt-10">
          <h2 id="past-h" className="font-display text-xl font-medium">Your earlier chats</h2>
          <ul className="mt-3 grid gap-2 text-sm">
            {chats.map((c) => (
              <li key={c.id}>
                <Link href={`/h/chat?chat=${c.id}`} aria-current={chat?.id === c.id ? "page" : undefined} className="underline-offset-4 hover:underline">{c.title}</Link>
                <span className="text-[var(--muted)]"> · {c.count} question{c.count === 1 ? "" : "s"} · {when(c.updatedAt)} UTC</span>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="mt-10 text-sm text-[var(--muted)]">No chats yet. Your questions and answers are kept here.</p>
      )}
    </>
  );
}

export default function ChatPage(props: PageProps<"/h/chat">) {
  return (
    <>
      <SectionHeading eyebrow="Private to you" title="Ask your hub" as="h1" />
      <p className="mt-4 max-w-prose text-[var(--muted)]">Ask a question about your own job list. It can read and explain; it cannot send, apply or change anything.</p>
      <Suspense fallback={<Loading />}>
        <ChatView searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
