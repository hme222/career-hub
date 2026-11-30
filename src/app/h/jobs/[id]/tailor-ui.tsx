import type { Tailoring } from "@/lib/hosted/tailor";

/**
 * "Tailor your resume" on one job: rule-based suggestions from the saved posting and the friend's
 * profile, computed during render. Plain text only, so posting wording can never become markup.
 */
export function TailorSuggestions({ tailoring }: { tailoring: Tailoring }) {
  const { addWording, gaps, notes } = tailoring;
  return (
    <>
      <p className="mt-2 text-sm text-[var(--muted)]">
        These are suggestions from the saved posting and your profile. Only add experience you truly have.
      </p>
      {addWording.length ? (
        <>
          <h3 className="mt-4 text-sm font-medium">The posting&apos;s words for what may be the same work</h3>
          <p className="mt-1 text-sm text-[var(--muted)]">Use the posting&apos;s word only if it describes work you actually did; if not, leave it.</p>
          <ul className="mt-2 grid gap-2 text-sm">
            {addWording.map((p) => (
              <li key={`${p.posting}|${p.yours}`} className="break-words">
                <span className="text-[var(--muted)]">Posting says:</span> {p.posting}
                <span className="text-[var(--muted)]"> · You wrote:</span> {p.yours}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {gaps.length ? <p className="mt-4 text-sm">Requirements your profile does not cover are listed under Fit check above.</p> : null}
      {notes.map((n) => <p key={n} className="mt-4 text-sm">{n}</p>)}
    </>
  );
}
