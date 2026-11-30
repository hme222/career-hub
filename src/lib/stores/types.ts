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
 * States of a model-written text the friend approves (follow-up drafts and cover letters), and the only
 * allowed moves between them. The moves live in one place, ./approval.ts, used by every store:
 *   (none)   -> draft     create always gives `draft`
 *   draft    -> approved  approve, only when the body is not empty (approving an approved text changes nothing)
 *   approved -> draft     edit: any edit sends the text back for approval and clears `approvedAt`
 *   draft    -> draft     edit
 * There is no `sent` state: the app never sends anything; the friend copies an approved text and sends it herself.
 * Refused: approving an empty body; editing or approving another user's text; creating one on another user's job.
 */
export type ApprovalStatus = "draft" | "approved";

/** One approvable text on one job. */
export type ApprovableText = { id: string; pipelineId: number; body: string; status: ApprovalStatus; createdAt: string; approvedAt?: string };

/** Follow-up draft states: the shared ApprovalStatus above. */
export type DraftStatus = ApprovalStatus;

export type FollowUpDraft = ApprovableText;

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

/** Longest cover letter body accepted (characters); the database enforces the same number. */
export const MAX_COVER_LETTER_CHARS = 8000;

/** A cover letter draft: same states and moves as a follow-up draft (see ApprovalStatus). */
export type CoverLetter = ApprovableText;

export interface CoverLetterStore {
  /** Saves a new letter (status `draft`) on one of this user's own jobs; throws "Job N not found." for any other job id. */
  create(u: UserId, pipelineId: number, body: string): Promise<CoverLetter>;
  /** The user's letters on one job, newest first; empty for a job that is not theirs. */
  list(u: UserId, pipelineId: number): Promise<CoverLetter[]>;
  /** Every letter the user has, oldest first (for the account export). */
  listAll(u: UserId): Promise<CoverLetter[]>;
  /** Replaces the body and sets the status back to `draft`, clearing `approvedAt`. Throws "Cover letter not found." for any letter that is not the user's. */
  edit(u: UserId, id: string, body: string): Promise<CoverLetter>;
  /** `draft` to `approved`; throws naming the body when it is empty, "Cover letter not found." for another user's letter. Approving an approved letter returns it unchanged. */
  approve(u: UserId, id: string): Promise<CoverLetter>;
}

/** Longest writing-voice sample accepted (characters); the database enforces the same number. */
export const MAX_VOICE_CHARS = 3000;

export type VoiceExport = { sample: string; updatedAt: string };
export type VoiceSettingsExport = { learnFromApproved: boolean; updatedAt: string };

export interface VoiceStore {
  /** The user's own writing sample, or null when there is none. */
  get(u: UserId): Promise<string | null>;
  /** The sample and when it was last saved (for the account export), or null. */
  getForExport(u: UserId): Promise<VoiceExport | null>;
  /** Replaces the user's sample. Throws naming the field (never the text) when it is empty or over MAX_VOICE_CHARS. */
  save(u: UserId, sample: string): Promise<void>;
  /** Removes the user's sample; nothing to remove is not an error. The learning setting is separate and stays. */
  remove(u: UserId): Promise<void>;
  /** Whether the user turned on learning from their approved drafts and letters; false when never set. */
  getLearn(u: UserId): Promise<boolean>;
  /** Turns learning from approved drafts and letters on or off for the user. */
  setLearn(u: UserId, on: boolean): Promise<void>;
  /** The learning setting and when it was last changed (for the account export), or null when never set. */
  getSettingsForExport(u: UserId): Promise<VoiceSettingsExport | null>;
}

/** Questions in one practice interview; after the last one is answered, the next turn is the feedback. */
export const MAX_QUESTIONS = 6;
/** Longest answer kept (characters); longer answers are cut to this, never refused. */
export const MAX_ANSWER_CHARS = 2000;
/** Longest interviewer question kept (characters). */
export const MAX_QUESTION_CHARS = 1000;
/** Longest feedback kept (characters); the database enforces the same number. */
export const MAX_FEEDBACK_CHARS = 4000;
/** Most turns one transcript may hold; the database enforces the same number (2 * MAX_QUESTIONS + 2). */
export const MAX_TRANSCRIPT_TURNS = 2 * MAX_QUESTIONS + 2;
/** Thrown by append and finish when the transcript changed since it was read (another tab saved a turn first). */
export const INTERVIEW_CHANGED = "This interview changed in another tab. Reload to continue.";
/** Thrown by append and finish on an interview that already has its feedback. */
export const INTERVIEW_FINISHED = "This interview is finished. Start a new one to practise again.";

export type InterviewTurn = { role: "interviewer" | "candidate"; text: string };
export type Interview = { id: string; pipelineId: number; transcript: InterviewTurn[]; done: boolean; feedback?: string; createdAt: string };

/**
 * Practice interviews on one job. Nothing is sent to the employer or anyone else: the friend answers questions here and reads the feedback.
 * append and finish take `expected`, the transcript length the caller read: the write happens only if the stored
 * transcript still has exactly that many turns and is not finished, so two tabs racing can never silently drop a turn
 * (the loser gets INTERVIEW_CHANGED). Turn and feedback errors name the field, never the text.
 */
export interface InterviewStore {
  /** A new, empty, open interview on one of this user's own jobs; throws "Job N not found." for any other job id. */
  start(u: UserId, pipelineId: number): Promise<Interview>;
  /** Adds turns; throws "Interview not found." for another user's interview, INTERVIEW_FINISHED, or INTERVIEW_CHANGED. */
  append(u: UserId, id: string, expected: number, turns: InterviewTurn[]): Promise<Interview>;
  /** Adds the last turns and the feedback and marks it done, with the same guards as append. */
  finish(u: UserId, id: string, expected: number, turns: InterviewTurn[], feedback: string): Promise<Interview>;
  /** One of the user's own interviews, or null. */
  get(u: UserId, id: string): Promise<Interview | null>;
  /** The user's interviews on one job, newest first; empty for a job that is not theirs. */
  list(u: UserId, pipelineId: number): Promise<Interview[]>;
  /** Every interview the user has, oldest first (for the account export). */
  listAll(u: UserId): Promise<Interview[]>;
}

export type Stores = { profile: ProfileStore; pipeline: PipelineStore; chats: ChatStore; notes: NoteStore; drafts: DraftStore; coverLetters: CoverLetterStore; voice: VoiceStore; interviews: InterviewStore };
