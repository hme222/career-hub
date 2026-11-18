import type { PipelineRecord, PipelineStage } from "@/lib/jobs/types";

/** Stages that mean you already sent the application (or it has been decided). */
const SENT: PipelineStage[] = ["applied", "replied", "interview", "offer", "closed"];

export function isSent(stage: PipelineStage | undefined): boolean {
  return stage !== undefined && SENT.includes(stage);
}

/** Splits packets into those still to review and those whose job is already applied to, using each packet's pipeline id. A packet with no matching job stays in review. */
export function splitPackets<P extends { pipelineId: string | null }>(packets: P[], records: Pick<PipelineRecord, "id" | "stage" | "appliedOn">[]): { review: P[]; applied: (P & { appliedOn?: string })[] } {
  const byId = new Map(records.map((r) => [String(r.id), r]));
  const review: P[] = [];
  const applied: (P & { appliedOn?: string })[] = [];
  for (const p of packets) {
    const r = p.pipelineId ? byId.get(p.pipelineId.trim()) : undefined;
    if (r && isSent(r.stage)) applied.push({ ...p, appliedOn: r.appliedOn });
    else review.push(p);
  }
  return { review, applied };
}
