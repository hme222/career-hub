import type { PipelineRecord } from "@/lib/jobs/types";

/**
 * The data block a friend's chat may send to Anthropic. Built from an
 * allow-list: each field is copied by name, so nothing added to a pipeline
 * record later (contacts, links, notes) can reach the model by accident.
 * Only that friend's own pipeline rows and the NAMES of their empty profile
 * fields go in. Never profile values, mail, portfolio, LinkedIn or packets.
 */

const cap = (s: string | undefined, n = 120): string => (s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/** Bounds the input tokens (and so the cost) of every chat turn. */
const MAX_ROWS = 40;
const DESCRIPTION_CHARS = 200;

export type FriendSnapshotInput = {
  today: string;
  pipeline: PipelineRecord[];
  /** Names of profile fields that are still empty. Never values. */
  missingProfileFields: string[];
};

export function buildFriendSnapshot(i: FriendSnapshotInput): Record<string, unknown> {
  return {
    today: i.today,
    pipeline: [...i.pipeline]
      .sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))
      .slice(0, MAX_ROWS)
      .map((j) => ({
      title: cap(j.title),
      company: cap(j.company, 80),
      stage: j.stage,
      appliedOn: j.appliedOn ?? null,
      nextFollowUp: j.nextFollowUp ?? null,
      hadReferral: j.referralStatus === "referred",
      description: cap(j.description, DESCRIPTION_CHARS),
    })),
    missingProfileFields: i.missingProfileFields.slice(0, 40).map((f) => cap(f, 60)),
  };
}
