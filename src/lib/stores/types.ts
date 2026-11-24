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

export type Stores = { profile: ProfileStore; pipeline: PipelineStore; chats: ChatStore };
