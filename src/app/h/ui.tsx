import type { PipelineStage } from "@/lib/jobs/types";
import { STAGE_LABELS, type JobFlags } from "@/lib/hosted/jobs-view";
import { STALE_DAYS } from "@/lib/jobs/constants";

/** Small shared pieces for the hosted pages. Every badge carries its text; colour only reinforces it. */

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <p role="status" className="py-10 text-sm text-[var(--muted)]">
      {label}…
    </p>
  );
}

const STAGE_TONE: Record<PipelineStage, string> = {
  saved: "badge-neutral",
  "fit-checked": "badge-neutral",
  applied: "badge-peach",
  replied: "badge-lilac",
  interview: "badge-lilac",
  offer: "badge-mint",
  closed: "badge-neutral",
};

export function StageBadge({ stage }: { stage: PipelineStage }) {
  return <span className={`badge ${STAGE_TONE[stage]}`}>{STAGE_LABELS[stage]}</span>;
}

/** "Follow-up due" and "Stale" badges: text first, colour second. Renders nothing when there is nothing to say. */
export function FlagBadges({ flags }: { flags: JobFlags }) {
  if (!flags.followUp && !flags.stale) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {flags.followUp ? <span className="badge badge-pink">{flags.followUp}</span> : null}
      {flags.stale ? <span className="badge badge-peach">Stale: no change in {STALE_DAYS}+ days</span> : null}
    </span>
  );
}

export function formatDate(iso: string | undefined): string {
  if (!iso) return "—";
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T00:00:00Z` : iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
}
