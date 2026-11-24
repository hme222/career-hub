import type { FitResult, Rating } from "@/lib/fit/check";
import type { ListingResult, ListingVerdict } from "@/lib/fit/listing";

/** Shows a fit check and a listing check. Ratings and verdicts are always written out; colour only reinforces them. */

const RATING_TONE: Record<Rating, string> = { strong: "badge-mint", partial: "badge-lilac", missing: "badge-pink", unclear: "badge-neutral" };
const RATING_LABEL: Record<Rating, string> = { strong: "Strong match", partial: "Partial match", missing: "Not in your profile", unclear: "Unclear" };
const VERDICT_TONE: Record<ListingVerdict, string> = { apply: "badge-mint", "apply with caution": "badge-peach", skip: "badge-pink" };
const VERDICT_LABEL: Record<ListingVerdict, string> = { apply: "No strong warning signs", "apply with caution": "Apply with caution", skip: "Probably skip" };

export function FitPanel({ fit, listing }: { fit: FitResult; listing: ListingResult }) {
  return (
    <div className="grid gap-6">
      <div>
        <p className="flex flex-wrap items-center gap-2">
          <span className="font-medium">Is the listing real?</span>
          <span className={`badge ${VERDICT_TONE[listing.verdict]}`}>{VERDICT_LABEL[listing.verdict]}</span>
        </p>
        {listing.signals.length ? (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">
            {listing.signals.map((s) => <li key={s}>{s}</li>)}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-[var(--muted)]">No warning signs in the wording.</p>
        )}
        <p className="mt-2 text-xs text-[var(--muted)]">{listing.note}</p>
      </div>

      <div>
        <p className="font-medium">How it lines up with your profile</p>
        <p className="mt-1 text-sm">{fit.angle}</p>
        {fit.strengths.length ? (
          <>
            <h4 className="mt-3 text-sm font-medium">Where you match</h4>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">{fit.strengths.map((s) => <li key={s}>{s}</li>)}</ul>
          </>
        ) : null}
        {fit.gaps.length ? (
          <>
            <h4 className="mt-3 text-sm font-medium">What the posting asks for that your profile does not show</h4>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">{fit.gaps.map((s) => <li key={s}>{s}</li>)}</ul>
          </>
        ) : null}
        {fit.wording.length ? (
          <>
            <h4 className="mt-3 text-sm font-medium">Wording to consider</h4>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-[var(--muted)]">{fit.wording.map((s) => <li key={s}>{s}</li>)}</ul>
          </>
        ) : null}
      </div>

      {fit.scorecard.length ? (
        <div>
          <p className="font-medium">Line by line</p>
          <ul className="mt-2 grid gap-2 text-sm">
            {fit.scorecard.map((row) => (
              <li key={`${row.category}-${row.line}`} className="rounded-xl bg-[var(--glass)] p-3">
                <span className="flex flex-wrap items-center gap-2">
                  <span className={`badge ${RATING_TONE[row.rating]}`}>{RATING_LABEL[row.rating]}</span>
                  <span className="text-xs text-[var(--muted)]">{row.requirement === "preferred" ? "Preferred" : "Required"} · {row.category}</span>
                </span>
                <span className="mt-1 block">{row.line}</span>
                {row.gap ? <span className="mt-1 block text-xs text-[var(--muted)]">{row.gap}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="text-sm text-[var(--muted)]">{fit.referralPrompt}</p>
    </div>
  );
}
