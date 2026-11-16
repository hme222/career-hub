import type { PipelineRecord } from "@/lib/jobs/types";
import { addToPipeline } from "./actions";

/** Presentational pieces for the dashboard. Colors come from the site's tokens so dark mode follows. */

type Stage = PipelineRecord["stage"];

export const STAGE_LABEL: Record<Stage, string> = {
  saved: "Saved",
  "fit-checked": "Fit checked",
  applied: "Applied",
  replied: "Replied",
  interview: "Interview",
  offer: "Offer",
  closed: "Closed",
};

const STAGE_COLOR: Record<Stage, string> = {
  saved: "var(--lilac)",
  "fit-checked": "var(--lilac)",
  applied: "var(--sky)",
  replied: "var(--mint)",
  interview: "var(--mint)",
  offer: "var(--butter)",
  closed: "var(--pink)",
};

const tint = (c: string, pct = 38) => `color-mix(in oklab, ${c} ${pct}%, transparent)`;

/** "2026-11-16T20:58:00Z" to "Nov 16, 3:58 PM" (this Mac's time); a bare date "2026-11-12" to "Nov 12". Null if it is not a date. */
export function fmtStamp(iso: string | undefined | null): string | null {
  if (!iso) return null;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const d = new Date(dateOnly ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return null;
  return dateOnly
    ? d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
    : d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** A line of "when was this last updated" facts for a box, such as [["Checked", iso], ["Newest email", "2026-11-12"]]. */
export function Stamp({ items }: { items: [string, string | undefined | null][] }) {
  const parts = items.flatMap(([label, iso]) => {
    const t = fmtStamp(iso);
    return t ? [{ label, t, iso: iso as string }] : [];
  });
  if (!parts.length) return null;
  return (
    <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
      {parts.map((p) => (
        <span key={p.label}>
          {p.label} <time dateTime={p.iso}>{p.t}</time>
        </span>
      ))}
    </p>
  );
}

export function Card({
  title,
  emoji,
  subtitle,
  stamp,
  children,
  className = "",
}: {
  title: string;
  emoji?: string;
  /** When the box was last updated: checked time, newest item, import time. */
  stamp?: [string, string | undefined | null][];
  /** One plain sentence on what this box is, so nothing on the page needs explaining. */
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`glass rounded-3xl p-6 sm:p-8 ${className}`}>
      <h2 className="font-display text-xl font-medium tracking-tight">
        {emoji ? <span aria-hidden className="mr-2">{emoji}</span> : null}
        {title}
      </h2>
      {subtitle ? <p className="mt-1 max-w-prose text-sm text-[var(--muted)]">{subtitle}</p> : null}
      {stamp ? <Stamp items={stamp} /> : null}
      <div className="mt-6 text-[0.95rem] leading-relaxed">{children}</div>
    </section>
  );
}

/** A labelled band of the page: a title, one sentence saying what it is for, then its boxes. */
export function Section({
  id,
  title,
  subtitle,
  children,
}: {
  id: string;
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="mt-16 scroll-mt-28">
      <h2 id={`${id}-h`} className="font-display text-3xl font-medium tracking-tight">
        {title}
      </h2>
      <p className="mt-2 max-w-prose text-[var(--muted)]">{subtitle}</p>
      <div className="mt-8 grid gap-8">{children}</div>
    </section>
  );
}

export function StatTile({
  value,
  label,
  note,
  color,
  emoji,
}: {
  value: number | string;
  label: string;
  note?: string;
  color: string;
  emoji: string;
}) {
  return (
    <div
      className="glass relative overflow-hidden rounded-3xl p-4 sm:p-5 transition motion-safe:hover:-translate-y-0.5"
      style={{ backgroundImage: `linear-gradient(135deg, ${tint(color, 42)}, transparent 70%)` }}
    >
      <span aria-hidden className="absolute right-3 top-2 text-2xl opacity-80">{emoji}</span>
      <p className="font-display text-4xl font-semibold leading-none tracking-tight sm:text-5xl">{value}</p>
      <p className="mt-2 text-sm font-medium">{label}</p>
      {note ? <p className="text-xs text-[var(--muted)]">{note}</p> : null}
    </div>
  );
}

export function StageBar({ jobs }: { jobs: PipelineRecord[] }) {
  const order: Stage[] = ["saved", "fit-checked", "applied", "replied", "interview", "offer", "closed"];
  const counts = order.map((s) => [s, jobs.filter((j) => j.stage === s).length] as const).filter(([, n]) => n > 0);
  if (!counts.length) return null;
  const label = counts.map(([s, n]) => `${n} ${STAGE_LABEL[s].toLowerCase()}`).join(", ");
  return (
    <div>
      <div role="img" aria-label={`Pipeline: ${label}`} className="flex h-4 w-full overflow-hidden rounded-full bg-[var(--glass)]">
        {counts.map(([s, n]) => (
          <div key={s} style={{ flexGrow: n, background: STAGE_COLOR[s] }} className="first:rounded-l-full last:rounded-r-full" />
        ))}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
        {counts.map(([s, n]) => (
          <li key={s} className="flex items-center gap-1.5">
            <span aria-hidden className="inline-block size-2.5 rounded-full" style={{ background: STAGE_COLOR[s] }} />
            {n} {STAGE_LABEL[s].toLowerCase()}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span className="badge" style={{ background: tint(STAGE_COLOR[stage], 45), color: "var(--foreground)" }}>
      {STAGE_LABEL[stage]}
    </span>
  );
}

export function ScoreMeter({ score, label }: { score: number; label: string }) {
  return (
    <span role="img" aria-label={`${label}: ${score} out of 5`} className="inline-flex items-center gap-1">
      {[1, 2, 3, 4, 5].map((i) => (
        <span
          key={i}
          aria-hidden
          className="h-2 w-4 rounded-full"
          style={{ background: i <= score ? "var(--accent)" : tint("var(--foreground)", 14) }}
        />
      ))}
    </span>
  );
}

const FAMILY_BADGE: Record<string, string> = {
  "UX Researcher": "badge-mint",
  "UX Engineer": "badge-peach",
  "Digital Product Designer": "badge-lilac",
};

export function FamilyBadge({ family }: { family: string }) {
  return <span className={`badge ${FAMILY_BADGE[family] ?? "badge-neutral"}`}>{family}</span>;
}

export function SaveButton({
  job,
}: {
  job: { title: string; company: string; url: string; source: string; emailDate: string };
}) {
  return (
    <form action={addToPipeline}>
      <input type="hidden" name="title" value={job.title} />
      <input type="hidden" name="company" value={job.company} />
      <input type="hidden" name="url" value={job.url} />
      <input type="hidden" name="source" value={job.source} />
      <input type="hidden" name="date" value={job.emailDate} />
      <button className="btn btn-ghost !px-3 !py-1 text-xs" aria-label={`Save ${job.title} to pipeline`}>
        + Save to pipeline
      </button>
    </form>
  );
}
