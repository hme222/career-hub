import type { Chat, ChatSummary, SavedTurn } from "../chats/store";
import type { PipelineInput } from "../jobs/pipeline";
import type { PipelineRecord } from "../jobs/types";
import type { Profile } from "../profile/schema";

/** Per-user storage for the hosted hub. Every method takes the user first, so one user can never reach another's rows. */

export type UserId = string;

export interface ProfileStore {
  get(u: UserId): Promise<Profile | null>;
  save(u: UserId, p: Profile): Promise<void>;
}

export interface PipelineStore {
  /** Returns the existing record when the same posting (company, title, url) is already saved for this user; the new input is dropped, not merged. */
  add(u: UserId, i: PipelineInput): Promise<PipelineRecord>;
  update(u: UserId, id: number, patch: Partial<PipelineInput>): Promise<PipelineRecord>;
  /** One record by id; undefined when it does not exist or belongs to someone else. */
  get(u: UserId, id: number): Promise<PipelineRecord | undefined>;
  list(u: UserId, f?: { stage?: PipelineRecord["stage"] }): Promise<PipelineRecord[]>;
  findByKey(u: UserId, q: { company: string; title: string; url?: string }): Promise<PipelineRecord | undefined>;
  dueFollowUps(u: UserId, today: string): Promise<PipelineRecord[]>;
  stale(u: UserId, today: string, days?: number): Promise<PipelineRecord[]>;
}

export interface ChatStore {
  append(u: UserId, chatId: string | null, t: Omit<SavedTurn, "at">): Promise<string>;
  list(u: UserId): Promise<ChatSummary[]>;
  get(u: UserId, id: string): Promise<Chat | null>;
  remove(u: UserId, id: string): Promise<void>;
}

/** Longest interview or call note text accepted (characters). */
export const MAX_NOTES_CHARS = 8000;
/** Caps on what the model's reply may store (characters); the database enforces the same numbers. */
export const MAX_SUMMARY_CHARS = 2000;
export const MAX_NEXT_FOCUS_CHARS = 1000;

export type JobNote = { id: string; pipelineId: number; raw: string; summary: string; nextFocus: string; createdAt: string };

export interface NoteStore {
  /** Saves a note on one of this user's own jobs; throws "Job N not found." for any other job id. */
  add(u: UserId, pipelineId: number, n: { raw: string; summary: string; nextFocus: string }): Promise<JobNote>;
  /** The user's notes on one job, newest first; empty for a job that is not theirs. */
  list(u: UserId, pipelineId: number): Promise<JobNote[]>;
  /** Every note the user has across all their jobs, oldest first (for the account export). */
  listAll(u: UserId): Promise<JobNote[]>;
}

/** Longest follow-up draft body accepted (characters); the database enforces the same number. */
export const MAX_DRAFT_CHARS = 4000;

/**
 * Follow-up draft states and the only allowed moves between them:
 *   (none)   -> draft     create always gives `draft`
 *   draft    -> approved  approve, only when the body is not empty (approving an approved draft changes nothing)
 *   approved -> draft     edit: any edit sends the draft back for approval and clears `approvedAt`
 *   draft    -> draft     edit
 * There is no `sent` state: the app never sends anything; the friend copies an approved draft and sends it herself.
 * Refused: approving an empty body; editing or approving another user's draft; creating a draft on another user's job.
 */
export type DraftStatus = "draft" | "approved";

export type FollowUpDraft = { id: string; pipelineId: number; body: string; status: DraftStatus; createdAt: string; approvedAt?: string };

export interface DraftStore {
  /** Saves a new draft (status `draft`) on one of this user's own jobs; throws "Job N not found." for any other job id. */
  create(u: UserId, pipelineId: number, body: string): Promise<FollowUpDraft>;
  /** The user's drafts on one job, newest first; empty for a job that is not theirs. */
  list(u: UserId, pipelineId: number): Promise<FollowUpDraft[]>;
  /** Every draft the user has, oldest first (for the account export). */
  listAll(u: UserId): Promise<FollowUpDraft[]>;
  /** Replaces the body and sets the status back to `draft`, clearing `approvedAt`. Throws "Draft not found." for any draft that is not the user's. */
  edit(u: UserId, id: string, body: string): Promise<FollowUpDraft>;
  /** `draft` to `approved`; throws naming the body when it is empty, "Draft not found." for another user's draft. Approving an approved draft returns it unchanged. */
  approve(u: UserId, id: string): Promise<FollowUpDraft>;
}

/** Longest writing-voice sample accepted (characters); the database enforces the same number. */
export const MAX_VOICE_CHARS = 3000;

export type VoiceExport = { sample: string; updatedAt: string };

export interface VoiceStore {
  /** The user's own writing sample, or null when there is none. */
  get(u: UserId): Promise<string | null>;
  /** The sample and when it was last saved (for the account export), or null. */
  getForExport(u: UserId): Promise<VoiceExport | null>;
  /** Replaces the user's sample. Throws naming the field (never the text) when it is empty or over MAX_VOICE_CHARS. */
  save(u: UserId, sample: string): Promise<void>;
  /** Removes the user's sample; nothing to remove is not an error. */
  remove(u: UserId): Promise<void>;
}

export type Stores = { profile: ProfileStore; pipeline: PipelineStore; chats: ChatStore; notes: NoteStore; drafts: DraftStore; voice: VoiceStore };
