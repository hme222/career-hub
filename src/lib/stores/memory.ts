import { randomUUID } from "node:crypto";
import type { Chat, SavedTurn } from "../chats/store";
import { MAX_CHATS, MAX_TURNS } from "../chats/limits";
import { jobKey } from "../jobs/job-key";
import { addDays, FOLLOW_UP_DAYS, isStale, STALE_DAYS } from "../jobs/constants";
import type { PipelineInput } from "../jobs/pipeline";
import { PIPELINE_STAGES, type PipelineRecord } from "../jobs/types";
import type { Profile } from "../profile/schema";
import { approveMove, checkBody, createdText, editedText } from "./approval";
import { checkFeedback, checkLength, checkTurns } from "./interview-rules";
import { MAX_COVER_LETTER_CHARS, MAX_DRAFT_CHARS, MAX_NEXT_FOCUS_CHARS, MAX_NOTES_CHARS, MAX_SUMMARY_CHARS, MAX_VOICE_CHARS, INTERVIEW_CHANGED, INTERVIEW_FINISHED, type ApprovableText, type Interview, type InterviewStore, type InterviewTurn, type CoverLetterStore, type VoiceExport, type VoiceSettingsExport, type VoiceStore, type ChatStore, type DraftStore, type JobNote, type NoteStore, type PipelineStore, type ProfileStore, type Stores, type UserId } from "./types";

/** In-memory stores for tests: same per-user rules as the hosted database, nothing written to disk. */

const INPUT_KEYS = new Set<string>([
  "title", "company", "employerDomain", "postingUrl", "description", "source", "stage",
  "contactName", "contactRelationship", "referralStatus", "appliedOn", "nextFollowUp", "notes",
]);
const ISO_DATE =/^\d{4}-\d{2}-\d{2}$/;

function validate(p: Partial<PipelineInput>): void {
  if (p.stage !== undefined && !PIPELINE_STAGES.includes(p.stage)) {
    throw new Error(`Unknown stage: expected one of ${PIPELINE_STAGES.join(", ")}.`);
  }
  for (const k of ["appliedOn", "nextFollowUp"] as const) {
    const v = p[k];
    if (v !== undefined && !ISO_DATE.test(v)) throw new Error(`${k} must be an ISO date (YYYY-MM-DD).`);
  }
}

export function memoryStores(opts: { now?: () => Date } = {}): Stores {
  const now = opts.now ?? (() => new Date());

  const profiles = new Map<UserId, Profile>();
  const profile: ProfileStore = {
    async get(u) {
      return profiles.get(u) ?? null;
    },
    async save(u, p) {
      profiles.set(u, { ...p, owner: {} });
    },
  };

  const jobs = new Map<UserId, PipelineRecord[]>();
  let nextId = 1;
  const rowsOf = (u: UserId) => jobs.get(u) ?? [];
  const pipeline: PipelineStore = {
    async add(u, input) {
      validate(input);
      const key = jobKey({ company: input.company, title: input.title, url: input.postingUrl });
      const existing = rowsOf(u).find((r) => r.jobKey === key);
      if (existing) return existing;
      const stamp = now().toISOString();
      const rec: PipelineRecord = { ...input, id: nextId++, jobKey: key, createdAt: stamp, updatedAt: stamp };
      jobs.set(u, [...rowsOf(u), rec]);
      return rec;
    },
    async update(u, id, patch) {
      validate(patch);
      const current = rowsOf(u).find((r) => r.id === id);
      if (!current) throw new Error(`Job ${id} not found.`);
      const effective: Partial<PipelineInput> = Object.fromEntries(Object.entries(patch).filter(([k]) => INPUT_KEYS.has(k)));
      if (patch.stage === "applied" && current.nextFollowUp === undefined && patch.nextFollowUp === undefined) {
        const applied = patch.appliedOn ?? current.appliedOn ?? now().toISOString().slice(0, 10);
        if (patch.appliedOn === undefined && current.appliedOn === undefined) effective.appliedOn = applied;
        effective.nextFollowUp = addDays(applied, FOLLOW_UP_DAYS);
      }
      if (Object.keys(effective).length === 0) return current;
      const next: PipelineRecord = { ...current, ...effective, updatedAt: now().toISOString() };
      jobs.set(u, rowsOf(u).map((r) => (r.id === id ? next : r)));
      return next;
    },
    async get(u, id) {
      return rowsOf(u).find((r) => r.id === id);
    },
    async list(u, f) {
      return rowsOf(u).filter((r) => !f?.stage || r.stage === f.stage);
    },
    async findByKey(u, q) {
      const key = jobKey(q);
      return rowsOf(u).find((r) => r.jobKey === key);
    },
    async dueFollowUps(u, today) {
      return rowsOf(u)
        .filter((r) => r.nextFollowUp !== undefined && r.nextFollowUp <= today && r.stage !== "closed")
        .toSorted((a, b) => a.nextFollowUp!.localeCompare(b.nextFollowUp!) || a.id - b.id);
    },
    async stale(u, today, days = STALE_DAYS) {
      return rowsOf(u)
        .filter((r) => isStale(r, today, days))
        .toSorted((a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.id - b.id);
    },
  };

  const chatRows = new Map<UserId, Chat[]>();
  const chatsOf = (u: UserId) => chatRows.get(u) ?? [];
  const title = (q: string) => (q.length > 70 ? `${q.slice(0, 67).trimEnd()}…` : q);
  const chats: ChatStore = {
    async append(u, chatId, turn) {
      const at = now().toISOString();
      const t: SavedTurn = { ...turn, lines: turn.lines.map((l) => l.slice(0, 6000)), question: turn.question.slice(0, 300), at };
      const rows = chatsOf(u);
      let chat = chatId ? rows.find((c) => c.id === chatId) : undefined;
      if (!chat) {
        chat = { id: randomUUID(), title: title(turn.question), startedAt: at, updatedAt: at, turns: [] };
        rows.push(chat);
      }
      chat.turns = [...chat.turns, t].slice(-MAX_TURNS);
      chat.updatedAt = at;
      chatRows.set(u, rows.toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, MAX_CHATS));
      return chat.id;
    },
    async list(u) {
      return chatsOf(u)
        .toSorted((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .map((c) => ({ id: c.id, title: c.title, startedAt: c.startedAt, updatedAt: c.updatedAt, count: c.turns.length, claude: c.turns.some((t) => t.source === "claude") }));
    },
    async get(u, id) {
      return chatsOf(u).find((c) => c.id === id) ?? null;
    },
    async remove(u, id) {
      chatRows.set(u, chatsOf(u).filter((c) => c.id !== id));
    },
  };

  const noteRows = new Map<UserId, JobNote[]>();
  const notes: NoteStore = {
    async add(u, pipelineId, n) {
      if (n.raw.length > MAX_NOTES_CHARS) throw new Error("Value for raw is too long.");
      if (n.summary.length > MAX_SUMMARY_CHARS) throw new Error("Value for summary is too long.");
      if (n.nextFocus.length > MAX_NEXT_FOCUS_CHARS) throw new Error("Value for nextFocus is too long.");
      if (!(await pipeline.get(u, pipelineId))) throw new Error(`Job ${pipelineId} not found.`);
      const note: JobNote = { id: randomUUID(), pipelineId, raw: n.raw, summary: n.summary, nextFocus: n.nextFocus, createdAt: now().toISOString() };
      noteRows.set(u, [...(noteRows.get(u) ?? []), note]);
      return note;
    },
    async list(u, pipelineId) {
      // Newest first; insertion order breaks ties between notes saved in the same millisecond.
      return (noteRows.get(u) ?? []).filter((x) => x.pipelineId === pipelineId).toReversed().toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    async listAll(u) {
      // Oldest first; toSorted is stable, so insertion order breaks ties.
      return (noteRows.get(u) ?? []).toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
  };

  /** Follow-up drafts and cover letters: same rules (./approval.ts), separate rows. */
  const approvalStore = (max: number, notFound: string): DraftStore & CoverLetterStore => {
    const rows = new Map<UserId, ApprovableText[]>();
    const rowsOfUser = (u: UserId) => rows.get(u) ?? [];
    const replace = (u: UserId, next: ApprovableText) => rows.set(u, rowsOfUser(u).map((d) => (d.id === next.id ? next : d)));
    return {
      async create(u, pipelineId, body) {
        checkBody(body, max);
        if (!(await pipeline.get(u, pipelineId))) throw new Error(`Job ${pipelineId} not found.`);
        const d = createdText({ id: randomUUID(), pipelineId, body, createdAt: now().toISOString() });
        rows.set(u, [...rowsOfUser(u), d]);
        return d;
      },
      async list(u, pipelineId) {
        return rowsOfUser(u).filter((d) => d.pipelineId === pipelineId).toReversed().toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
      },
      async listAll(u) {
        return [...rowsOfUser(u)];
      },
      async edit(u, id, body) {
        checkBody(body, max);
        const cur = rowsOfUser(u).find((d) => d.id === id);
        if (!cur) throw new Error(notFound);
        const next = editedText(cur, body);
        replace(u, next);
        return next;
      },
      async approve(u, id) {
        const cur = rowsOfUser(u).find((d) => d.id === id);
        if (!cur) throw new Error(notFound);
        if (approveMove(cur) === "unchanged") return cur;
        const next: ApprovableText = { ...cur, status: "approved", approvedAt: now().toISOString() };
        replace(u, next);
        return next;
      },
    };
  };
  const drafts: DraftStore = approvalStore(MAX_DRAFT_CHARS, "Draft not found.");
  const coverLetters: CoverLetterStore = approvalStore(MAX_COVER_LETTER_CHARS, "Cover letter not found.");

  const voiceRows = new Map<UserId, VoiceExport>();
  const voiceSettingRows = new Map<UserId, VoiceSettingsExport>();
  const voice: VoiceStore = {
    async get(u) {
      return voiceRows.get(u)?.sample ?? null;
    },
    async getForExport(u) {
      const v = voiceRows.get(u);
      return v ? { ...v } : null;
    },
    async save(u, sample) {
      if (sample.length > MAX_VOICE_CHARS) throw new Error("Value for sample is too long.");
      if (!sample.trim()) throw new Error("Value for sample is empty.");
      voiceRows.set(u, { sample, updatedAt: now().toISOString() });
    },
    async remove(u) {
      voiceRows.delete(u);
    },
    async getLearn(u) {
      return voiceSettingRows.get(u)?.learnFromApproved ?? false;
    },
    async setLearn(u, on) {
      voiceSettingRows.set(u, { learnFromApproved: on === true, updatedAt: now().toISOString() });
    },
    async getSettingsForExport(u) {
      const v = voiceSettingRows.get(u);
      return v ? { ...v } : null;
    },
  };

  /** Practice interviews: the same expected-length guard as the database store, so a lost race is tested here too. */
  const interviewRows = new Map<UserId, Interview[]>();
  const interviewsOf = (u: UserId) => interviewRows.get(u) ?? [];
  const copy = (i: Interview): Interview => ({ ...i, transcript: i.transcript.map((t) => ({ ...t })) });
  const guarded = (u: UserId, id: string, expected: number, turns: InterviewTurn[]): Interview => {
    checkTurns(turns);
    const cur = interviewsOf(u).find((i) => i.id === id);
    if (!cur) throw new Error("Interview not found.");
    if (cur.done) throw new Error(INTERVIEW_FINISHED);
    if (cur.transcript.length !== expected) throw new Error(INTERVIEW_CHANGED);
    checkLength(expected + turns.length);
    return cur;
  };
  const save = (u: UserId, next: Interview) => {
    interviewRows.set(u, interviewsOf(u).map((i) => (i.id === next.id ? next : i)));
    return copy(next);
  };
  const interviews: InterviewStore = {
    async start(u, pipelineId) {
      if (!(await pipeline.get(u, pipelineId))) throw new Error(`Job ${pipelineId} not found.`);
      const i: Interview = { id: randomUUID(), pipelineId, transcript: [], done: false, createdAt: now().toISOString() };
      interviewRows.set(u, [...interviewsOf(u), i]);
      return copy(i);
    },
    async append(u, id, expected, turns) {
      const cur = guarded(u, id, expected, turns);
      return save(u, { ...cur, transcript: [...cur.transcript, ...turns.map((t) => ({ role: t.role, text: t.text }))] });
    },
    async finish(u, id, expected, turns, feedback) {
      checkFeedback(feedback);
      const cur = guarded(u, id, expected, turns);
      return save(u, { ...cur, transcript: [...cur.transcript, ...turns.map((t) => ({ role: t.role, text: t.text }))], done: true, feedback });
    },
    async get(u, id) {
      const i = interviewsOf(u).find((x) => x.id === id);
      return i ? copy(i) : null;
    },
    async list(u, pipelineId) {
      return interviewsOf(u).filter((i) => i.pipelineId === pipelineId).toReversed().toSorted((a, b) => b.createdAt.localeCompare(a.createdAt)).map(copy);
    },
    async listAll(u) {
      return interviewsOf(u).toSorted((a, b) => a.createdAt.localeCompare(b.createdAt)).map(copy);
    },
  };

  return { profile, pipeline, chats, notes, drafts, coverLetters, voice, interviews };
}
