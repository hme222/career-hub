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
          <h3 className="mt-4 text-sm font-medium">Same work, the posting&apos;s words</h3>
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
      {gaps.length ? (
        <>
          <h3 className="mt-4 text-sm font-medium">Not in your profile</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm break-words">{gaps.map((g) => <li key={g}>{g}</li>)}</ul>
        </>
      ) : null}
      {notes.map((n) => <p key={n} className="mt-4 text-sm">{n}</p>)}
    </>
  );
}
