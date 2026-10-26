import type { WorkMode } from "@/lib/jobs";

type Tone = "neutral" | "mint" | "lilac" | "peach" | "pink";

/**
 * Colour is a hint, never the only signal: every badge also carries its text
 * label ("Remote", "Hybrid", ...).
 */
export function Badge({
  children,
  tone = "neutral",
}: {
  children: React.ReactNode;
  tone?: Tone;
}) {
  return <span className={`badge badge-${tone}`}>{children}</span>;
}

export const WORK_MODE_TONES: Record<WorkMode, Tone> = {
  remote: "mint",
  hybrid: "lilac",
  onsite: "peach",
};
