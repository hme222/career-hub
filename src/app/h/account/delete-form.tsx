"use client";

import { useActionState } from "react";
import { deleteAccountForm, type DeleteState } from "./actions";

export function DeleteForm() {
  const [state, run, pending] = useActionState<DeleteState, FormData>(deleteAccountForm, null);
  return (
    <form action={run} className="mt-4 grid gap-4">
      <div>
        <label htmlFor="confirm" className="text-sm font-medium">Type DELETE in capitals to confirm</label>
        <input id="confirm" name="confirm" required autoComplete="off" spellCheck={false} aria-describedby="confirm-d" className="field mt-1.5" />
        <p id="confirm-d" className="mt-1 text-xs text-[var(--muted)]">This removes your profile, jobs, chats, notes, drafts, cover letters, practice interviews and writing voice, and your sign-in. It cannot be undone. Copies in the database provider&apos;s backups expire on the provider&apos;s own schedule. To use the hub again you would need a new invite.</p>
      </div>
      <p role="status" aria-live="polite" className={`text-sm ${state?.message ? "font-medium" : "sr-only"}`}>{state?.message ?? ""}</p>
      <div>
        <button type="submit" disabled={pending} className="btn btn-ghost">{pending ? "Deleting…" : "Delete my account"}</button>
      </div>
    </form>
  );
}
