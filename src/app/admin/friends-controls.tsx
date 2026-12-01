"use client";

import { createContext, startTransition, useActionState, useContext, useEffect, useRef, useState, type FormEvent } from "react";
import { ConfirmStep } from "@/app/dashboard/confirm-step";
import { addInviteAction, revokeInviteAction, type InviteState } from "./actions";

type Notice = { ok: boolean; message: string } | null;
const NoticeContext = createContext<(n: Notice) => void>(() => {});

/**
 * Holds the revoke result above the table: revoking changes or removes the row, so the message
 * cannot live inside it.
 */
export function RevokeNotices({ children }: { children: React.ReactNode }) {
  const [notice, setNotice] = useState<Notice>(null);
  const box = useRef<HTMLParagraphElement>(null);
  // Revoking removes or replaces the focused button, so focus moves to the result instead of falling to <body>.
  useEffect(() => {
    if (notice) box.current?.focus();
  }, [notice]);
  return (
    <NoticeContext.Provider value={setNotice}>
      <p
        ref={box}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        className={notice ? `mt-4 rounded-xl p-3 text-sm ${notice.ok ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}` : "sr-only"}
      >
        {notice?.message ?? ""}
      </p>
      {children}
    </NoticeContext.Provider>
  );
}

export function RevokeButton({ email }: { email: string }) {
  const setNotice = useContext(NoticeContext);
  return (
    <ConfirmStep
      label="Revoke invite"
      question="Revoke?"
      confirmLabel="Yes"
      ariaLabel={`Revoke invite: ${email}`}
      className="text-sm text-[var(--muted)] underline hover:text-foreground"
      onConfirm={async () => {
        try {
          setNotice(await revokeInviteAction(email));
        } catch {
          setNotice({ ok: false, message: "Couldn't remove the invite just now. Try again." });
        }
      }}
    />
  );
}

export function InviteForm() {
  const [state, run, pending] = useActionState<InviteState, FormData>(addInviteAction, null);
  const form = useRef<HTMLFormElement>(null);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => run(data));
  };
  // Clear the field only after a successful add, so a typo is still there to fix.
  useEffect(() => {
    if (state?.ok) form.current?.reset();
  }, [state]);

  return (
    <form ref={form} onSubmit={submit} className="glass mt-6 grid gap-3 rounded-3xl p-6">
      <div>
        <label htmlFor="invite-email" className="text-sm font-medium">Friend&apos;s email</label>
        <div className="mt-1.5 flex flex-wrap gap-3">
          <input id="invite-email" name="email" type="email" required autoComplete="off" aria-describedby="invite-email-d" className="field min-w-0 flex-1" />
          <button type="submit" disabled={pending} className="btn btn-primary">{pending ? "Adding…" : "Add invite"}</button>
        </div>
        <p id="invite-email-d" className="mt-1.5 text-xs text-[var(--muted)]">This only lets them sign in. Nothing is sent to them.</p>
      </div>
      <p role="status" aria-live="polite" className={state?.message ? `rounded-xl p-3 text-sm ${state.ok ? "bg-emerald-50 text-emerald-900" : "bg-amber-50 text-amber-900"}` : "sr-only"}>
        {state?.message ?? ""}
      </p>
    </form>
  );
}
