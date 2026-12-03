import type { SupabaseClient } from "@supabase/supabase-js";
import type { Chat, SavedTurn } from "../chats/store";
import { MAX_CHATS, MAX_TURNS } from "../chats/limits";
import { addDays, FOLLOW_UP_DAYS, isStale, STALE_DAYS, STALE_STAGES } from "../jobs/constants";
import { jobKey } from "../jobs/job-key";
import type { PipelineInput } from "../jobs/pipeline";
import { PIPELINE_STAGES, type PipelineRecord } from "../jobs/types";
import { ProfileSchema } from "../profile/schema";
import { fetchAll } from "./paging";
import { approveMove, checkBody, EDIT_STATUS } from "./approval";
import { checkFeedback, checkLength, checkTurns, toTurns } from "./interview-rules";
import { MAX_COVER_LETTER_CHARS, MAX_DRAFT_CHARS, MAX_NEXT_FOCUS_CHARS, MAX_NOTES_CHARS, MAX_SUMMARY_CHARS, MAX_VOICE_CHARS, INTERVIEW_CHANGED, INTERVIEW_FINISHED, type ApprovableText, type Interview, type InterviewStore, type InterviewTurn, type ApprovalStatus, type CoverLetterStore, type VoiceStore, type ChatStore, type DraftStore, type JobNote, type NoteStore, type PipelineStore, type ProfileStore, type Stores, type UserId } from "./types";

/**
 * Hosted stores on Supabase. They take the USER-SCOPED client (the signed-in friend's own
 * session), never the service-role key: row level security is the real wall between users, and
 * every query here also filters by user_id as a second layer. Ids that arrive from callers are
 * checked for shape and never trusted to pick a row outside the caller's own. Errors name the
 * operation, fields and ids only: never row values, and never the database's own message,
 * which can echo values.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(op: string, error: { code?: string } | null): Error {
  return new Error(`${op} failed${error?.code ? ` (database code ${error.code})` : ""}.`);
}

function requireUser(u: UserId): void {
  if (!UUID.test(u)) throw new Error("A valid user id is required.");
}

function requireId(id: number): void {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Job id must be a positive whole number.");
}

function validate(p: Partial<PipelineInput>): void {
  if (p.stage !== undefined && !PIPELINE_STAGES.includes(p.stage)) {
    throw new Error(`Unknown stage: expected one of ${PIPELINE_STAGES.join(", ")}.`);
  }
  for (const k of ["appliedOn", "nextFollowUp"] as const) {
    const v = p[k];
    if (v !== undefined && !ISO_DATE.test(v)) throw new Error(`${k} must be an ISO date (YYYY-MM-DD).`);
  }
}

// postedOn and repliedOn are local-only for now: the hosted table has no such columns yet, so they are never written here.
type HostedKey = Exclude<keyof PipelineInput, "postedOn" | "repliedOn">;
const COLUMNS: Record<HostedKey, string> = {
  title: "title",
  company: "company",
  employerDomain: "employer_domain",
  postingUrl: "posting_url",
  description: "description",
  source: "source",
  stage: "stage",
  contactName: "contact_name",
  contactRelationship: "contact_relationship",
  referralStatus: "referral_status",
  appliedOn: "applied_on",
  nextFollowUp: "next_follow_up",
  notes: "notes",
};

type Row = Record<string, string | number | null>;
const iso = (v: string | number | null) => new Date(v as string).toISOString();

function toRecord(r: Row): PipelineRecord {
  const opt = (v: string | number | null) => (v === null || v === undefined ? undefined : (v as string));
  return {
    id: r.id as number,
    title: r.title as string,
    company: r.company as string,
    employerDomain: r.employer_domain as string,
    postingUrl: r.posting_url as string,
    description: opt(r.description),
    source: r.source as PipelineRecord["source"],
    stage: r.stage as PipelineRecord["stage"],
    contactName: opt(r.contact_name),
    contactRelationship: opt(r.contact_relationship),
    referralStatus: opt(r.referral_status) as PipelineRecord["referralStatus"],
    appliedOn: opt(r.applied_on),
    nextFollowUp: opt(r.next_follow_up),
    notes: opt(r.notes),
    jobKey: r.job_key as string,
    createdAt: iso(r.created_at),
    updatedAt: iso(r.updated_at ?? r.created_at),
  };
}

const title = (q: string) => (q.length > 70 ? `${q.slice(0, 67).trimEnd()}…` : q);

export function supabaseStores(client: SupabaseClient): Stores {
  const profile: ProfileStore = {
    async get(u) {
      requireUser(u);
      const { data, error } = await client.from("profiles").select("data").eq("user_id", u).maybeSingle();
      if (error) throw fail("Profile read", error);
      if (!data) return null;
      const parsed = ProfileSchema.safeParse(data.data);
      if (!parsed.success) {
        throw new Error(`Stored profile has the wrong shape at: ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}.`);
      }
      return parsed.data;
    },
    async save(u, p) {
      requireUser(u);
      // Owner-only answers (address, work authorization, salary) never leave the owner's own machine.
      const parsed = ProfileSchema.safeParse({ ...p, owner: {} });
      if (!parsed.success) {
        throw new Error(`Refusing to save profile: invalid at ${parsed.error.issues.map((i) => i.path.join(".")).join(", ")}.`);
      }
      const { error } = await client.from("profiles").upsert({ user_id: u, data: parsed.data }, { onConflict: "user_id" });
      if (error) throw fail("Profile save", error);
    },
  };

  const byKey = async (u: UserId, key: string): Promise<PipelineRecord | undefined> => {
    const { data, error } = await client.from("pipeline_items").select("*").eq("user_id", u).eq("job_key", key).order("id").limit(1);
    if (error) throw fail("Job lookup", error);
    return data?.[0] ? toRecord(data[0] as Row) : undefined;
  };

  const pipeline: PipelineStore = {
    async add(u, input) {
      requireUser(u);
      validate(input);
      const key = jobKey({ company: input.company, title: input.title, url: input.postingUrl });
      const existing = await byKey(u, key);
      if (existing) return existing;
      const row: Row = { user_id: u, job_key: key };
      for (const k of Object.keys(COLUMNS) as HostedKey[]) row[COLUMNS[k]] = input[k] ?? null;
      const { data, error } = await client.from("pipeline_items").insert(row).select("*").single();
      if (error) {
        // Two tabs adding the same posting at once: the unique (user_id, job_key) index lets one win.
        if (error.code === "23505") {
          const winner = await byKey(u, key);
          if (winner) return winner;
        }
        throw fail("Job add", error);
      }
      return toRecord(data as Row);
    },
    async get(u, id) {
      requireUser(u);
      // An id that cannot name a row finds nothing (same as the in-memory store).
      if (!Number.isSafeInteger(id) || id <= 0) return undefined;
      const { data, error } = await client.from("pipeline_items").select("*").eq("user_id", u).eq("id", id).maybeSingle();
      if (error) throw fail("Job read", error);
      return data ? toRecord(data as Row) : undefined;
    },
    async update(u, id, patch) {
      requireUser(u);
      requireId(id);
      validate(patch);
      const current = await pipeline.get(u, id);
      if (!current) throw new Error(`Job ${id} not found.`);
      const effective: Partial<PipelineInput> = { ...patch };
      if (patch.stage === "applied" && current.nextFollowUp === undefined && patch.nextFollowUp === undefined) {
        const applied = patch.appliedOn ?? current.appliedOn ?? new Date().toISOString().slice(0, 10);
        if (patch.appliedOn === undefined && current.appliedOn === undefined) effective.appliedOn = applied;
        effective.nextFollowUp = addDays(applied, FOLLOW_UP_DAYS);
      }
      const set: Row = {};
      for (const k of (Object.keys(effective) as HostedKey[]).filter((k) => Object.hasOwn(COLUMNS, k))) {
        set[COLUMNS[k]] = effective[k] ?? null;
      }
      // Nothing to change (empty patch or only unknown keys): hand back the current row untouched.
      if (Object.keys(set).length === 0) return current;
      // updated_at is stamped by the database trigger.
      const { data, error } = await client.from("pipeline_items").update(set).eq("user_id", u).eq("id", id).select("*");
      if (error) throw fail("Job update", error);
      if (!data?.[0]) throw new Error(`Job ${id} not found.`);
      return toRecord(data[0] as Row);
    },
    async list(u, f) {
      requireUser(u);
      const rows = await fetchAll<Row>(
        (from, to) => {
          let q = client.from("pipeline_items").select("*").eq("user_id", u);
          if (f?.stage) q = q.eq("stage", f.stage);
          return q.order("id").range(from, to);
        },
        (e) => fail("Job list", e),
      );
      return rows.map(toRecord);
    },
    async findByKey(u, q) {
      requireUser(u);
      return byKey(u, jobKey(q));
    },
    async dueFollowUps(u, today) {
      requireUser(u);
      if (!ISO_DATE.test(today)) throw new Error("today must be an ISO date (YYYY-MM-DD).");
      const rows = await fetchAll<Row>(
        (from, to) =>
          client
            .from("pipeline_items")
            .select("*")
            .eq("user_id", u)
            .not("next_follow_up", "is", null)
            .lte("next_follow_up", today)
            .neq("stage", "closed")
            .order("next_follow_up")
            .order("id")
            .range(from, to),
        (e) => fail("Follow-up lookup", e),
      );
      return rows.map(toRecord);
    },
    async stale(u, today, days = STALE_DAYS) {
      requireUser(u);
      if (!ISO_DATE.test(today)) throw new Error("today must be an ISO date (YYYY-MM-DD).");
      const rows = await fetchAll<Row>(
        (from, to) =>
          client
            .from("pipeline_items")
            .select("*")
            .eq("user_id", u)
            .in("stage", [...STALE_STAGES])
            .order("updated_at")
            .order("id")
            .range(from, to),
        (e) => fail("Stale lookup", e),
      );
      // Same rule as the local pipeline: the shared isStale decides, on the date part of updatedAt.
      return rows.map(toRecord).filter((r) => isStale(r, today, days));
    },
  };

  const toChat = (r: Row & { turns: unknown }): Chat => ({
    id: r.id as string,
    title: r.title as string,
    startedAt: iso(r.started_at),
    updatedAt: iso(r.updated_at),
    turns: (Array.isArray(r.turns) ? r.turns : []) as SavedTurn[],
  });

  const chats: ChatStore = {
    async append(u, chatId, turn) {
      requireUser(u);
      const at = new Date().toISOString();
      const t: SavedTurn = { ...turn, lines: turn.lines.map((l) => l.slice(0, 6000)), question: turn.question.slice(0, 300), at };
      let existing: Chat | null = null;
      // An id that is not a UUID cannot name a chat, so it starts a new one (same as an unknown id).
      if (chatId && UUID.test(chatId)) existing = await chats.get(u, chatId);
      let id: string;
      if (existing) {
        id = existing.id;
        const turns = [...existing.turns, t].slice(-MAX_TURNS);
        const { data, error } = await client.from("chats").update({ turns }).eq("user_id", u).eq("id", id).select("id");
        if (error) throw fail("Chat update", error);
        if (!data?.[0]) throw new Error(`Chat ${id} not found.`);
      } else {
        const { data, error } = await client.from("chats").insert({ user_id: u, title: title(turn.question), turns: [t] }).select("id").single();
        if (error) throw fail("Chat create", error);
        id = data.id as string;
      }
      // Keep only the newest MAX_CHATS chats.
      const { data: old, error: oldErr } = await client
        .from("chats")
        .select("id")
        .eq("user_id", u)
        .order("updated_at", { ascending: false })
        .order("id")
        .range(MAX_CHATS, MAX_CHATS + 999);
      if (oldErr) throw fail("Chat trim", oldErr);
      const drop = (old ?? []).map((r) => r.id as string).filter((x) => x !== id);
      if (drop.length) {
        const { error } = await client.from("chats").delete().eq("user_id", u).in("id", drop);
        if (error) throw fail("Chat trim", error);
      }
      return id;
    },
    async list(u) {
      requireUser(u);
      const { data, error } = await client.from("chats").select("*").eq("user_id", u).order("updated_at", { ascending: false }).order("id").limit(MAX_CHATS);
      if (error) throw fail("Chat list", error);
      return (data ?? []).map((r) => {
        const c = toChat(r as Row & { turns: unknown });
        return { id: c.id, title: c.title, startedAt: c.startedAt, updatedAt: c.updatedAt, count: c.turns.length, claude: c.turns.some((x) => x.source === "claude") };
      });
    },
    async get(u, id) {
      requireUser(u);
      if (!UUID.test(id)) return null;
      const { data, error } = await client.from("chats").select("*").eq("user_id", u).eq("id", id).maybeSingle();
      if (error) throw fail("Chat read", error);
      return data ? toChat(data as Row & { turns: unknown }) : null;
    },
    async remove(u, id) {
      requireUser(u);
      if (!UUID.test(id)) return;
      const { error } = await client.from("chats").delete().eq("user_id", u).eq("id", id);
      if (error) throw fail("Chat remove", error);
    },
  };

  const toNote = (r: Row): JobNote => ({
    id: r.id as string,
    pipelineId: r.pipeline_id as number,
    raw: r.raw as string,
    summary: r.summary as string,
    nextFocus: r.next_focus as string,
    createdAt: iso(r.created_at),
  });

  const notes: NoteStore = {
    async add(u, pipelineId, n) {
      requireUser(u);
      requireId(pipelineId);
      if (n.raw.length > MAX_NOTES_CHARS) throw new Error("Value for raw is too long.");
      if (n.summary.length > MAX_SUMMARY_CHARS) throw new Error("Value for summary is too long.");
      if (n.nextFocus.length > MAX_NEXT_FOCUS_CHARS) throw new Error("Value for nextFocus is too long.");
      const { data, error } = await client
        .from("job_notes")
        .insert({ user_id: u, pipeline_id: pipelineId, raw: n.raw, summary: n.summary, next_focus: n.nextFocus })
        .select("*")
        .single();
      if (error) {
        // The composite foreign key only matches this user's own job rows.
        if (error.code === "23503") throw new Error(`Job ${pipelineId} not found.`);
        throw fail("Note add", error);
      }
      return toNote(data as Row);
    },
    async list(u, pipelineId) {
      requireUser(u);
      if (!Number.isSafeInteger(pipelineId) || pipelineId <= 0) return [];
      const rows = await fetchAll<Row>(
        (from, to) => client.from("job_notes").select("*").eq("user_id", u).eq("pipeline_id", pipelineId).order("created_at", { ascending: false }).order("id").range(from, to),
        (e) => fail("Note list", e),
      );
      return rows.map(toNote);
    },
    async listAll(u) {
      requireUser(u);
      const rows = await fetchAll<Row>(
        (from, to) => client.from("job_notes").select("*").eq("user_id", u).order("created_at").order("id").range(from, to),
        (e) => fail("Note list", e),
      );
      return rows.map(toNote);
    },
  };

  const toText = (r: Row): ApprovableText => ({
    id: r.id as string,
    pipelineId: r.pipeline_id as number,
    body: r.body as string,
    status: r.status as ApprovalStatus,
    createdAt: iso(r.created_at),
    ...(r.approved_at ? { approvedAt: iso(r.approved_at) } : {}),
  });

  /**
   * Follow-up drafts (follow_up_drafts) and cover letters (cover_letters): same columns, grants and rules
   * (./approval.ts), separate tables. `noun` names the kind in errors ("Draft", "Cover letter").
   */
  const approvalStore = (table: "follow_up_drafts" | "cover_letters", max: number, noun: string): DraftStore & CoverLetterStore => {
    const notFound = `${noun} not found.`;
    const requireTextId = (id: string) => {
      if (!UUID.test(id)) throw new Error(notFound);
    };
    return {
      async create(u, pipelineId, body) {
        requireUser(u);
        requireId(pipelineId);
        checkBody(body, max);
        // status takes its column default, `draft`: the grant lets a user insert no other value.
        const { data, error } = await client.from(table).insert({ user_id: u, pipeline_id: pipelineId, body }).select("*").single();
        if (error) {
          // The composite foreign key only matches this user's own job rows.
          if (error.code === "23503") throw new Error(`Job ${pipelineId} not found.`);
          throw fail(`${noun} add`, error);
        }
        return toText(data as Row);
      },
      async list(u, pipelineId) {
        requireUser(u);
        if (!Number.isSafeInteger(pipelineId) || pipelineId <= 0) return [];
        const rows = await fetchAll<Row>(
          (from, to) => client.from(table).select("*").eq("user_id", u).eq("pipeline_id", pipelineId).order("created_at", { ascending: false }).order("id").range(from, to),
          (e) => fail(`${noun} list`, e),
        );
        return rows.map(toText);
      },
      async listAll(u) {
        requireUser(u);
        const rows = await fetchAll<Row>(
          (from, to) => client.from(table).select("*").eq("user_id", u).order("created_at").order("id").range(from, to),
          (e) => fail(`${noun} list`, e),
        );
        return rows.map(toText);
      },
      async edit(u, id, body) {
        requireUser(u);
        requireTextId(id);
        checkBody(body, max);
        const { data, error } = await client.from(table).update({ body, ...EDIT_STATUS }).eq("user_id", u).eq("id", id).select("*");
        if (error) throw fail(`${noun} edit`, error);
        if (!data?.[0]) throw new Error(notFound);
        return toText(data[0] as Row);
      },
      async approve(u, id) {
        requireUser(u);
        requireTextId(id);
        const { data: cur, error: readError } = await client.from(table).select("*").eq("user_id", u).eq("id", id).maybeSingle();
        if (readError) throw fail(`${noun} read`, readError);
        if (!cur) throw new Error(notFound);
        const row = toText(cur as Row);
        if (approveMove(row) === "unchanged") return row;
        // Only a row still in `draft` moves; the database also refuses `approved` with an empty body.
        const { data, error } = await client.from(table).update({ status: "approved", approved_at: new Date().toISOString() }).eq("user_id", u).eq("id", id).eq("status", "draft").select("*");
        if (error) {
          if (error.code === "23514") throw new Error("Value for body is empty.");
          throw fail(`${noun} approve`, error);
        }
        if (!data?.[0]) {
          // Lost a race with another tab: report whatever the row is now.
          const { data: latest, error: e2 } = await client.from(table).select("*").eq("user_id", u).eq("id", id).maybeSingle();
          if (e2) throw fail(`${noun} read`, e2);
          if (!latest) throw new Error(notFound);
          return toText(latest as Row);
        }
        return toText(data[0] as Row);
      },
    };
  };

  const drafts: DraftStore = approvalStore("follow_up_drafts", MAX_DRAFT_CHARS, "Draft");
  const coverLetters: CoverLetterStore = approvalStore("cover_letters", MAX_COVER_LETTER_CHARS, "Cover letter");

  const voice: VoiceStore = {
    async get(u) {
      requireUser(u);
      const { data, error } = await client.from("voice_samples").select("sample").eq("user_id", u).maybeSingle();
      if (error) throw fail("Voice read", error);
      return data ? ((data as Row).sample as string) : null;
    },
    async getForExport(u) {
      requireUser(u);
      const { data, error } = await client.from("voice_samples").select("sample,updated_at").eq("user_id", u).maybeSingle();
      if (error) throw fail("Voice read", error);
      return data ? { sample: (data as Row).sample as string, updatedAt: iso((data as Row).updated_at) } : null;
    },
    async save(u, sample) {
      requireUser(u);
      if (sample.length > MAX_VOICE_CHARS) throw new Error("Value for sample is too long.");
      if (!sample.trim()) throw new Error("Value for sample is empty.");
      // Update first, then insert: an upsert would need update on user_id, which the grant withholds. updated_at is set by the table's trigger.
      const upd = await client.from("voice_samples").update({ sample }).eq("user_id", u).select("user_id");
      if (upd.error) throw fail("Voice save", upd.error);
      if (upd.data?.length) return;
      const ins = await client.from("voice_samples").insert({ user_id: u, sample });
      if (!ins.error) return;
      if (ins.error.code !== "23505") throw fail("Voice save", ins.error);
      // Another tab inserted between our update and insert: update again.
      const again = await client.from("voice_samples").update({ sample }).eq("user_id", u);
      if (again.error) throw fail("Voice save", again.error);
    },
    async remove(u) {
      requireUser(u);
      const { error } = await client.from("voice_samples").delete().eq("user_id", u);
      if (error) throw fail("Voice remove", error);
    },
    async getLearn(u) {
      requireUser(u);
      const { data, error } = await client.from("voice_settings").select("learn_from_approved").eq("user_id", u).maybeSingle();
      if (error) throw fail("Voice setting read", error);
      // No row means never set: off.
      return data ? (data as { learn_from_approved: unknown }).learn_from_approved === true : false;
    },
    async setLearn(u, on) {
      requireUser(u);
      const learn_from_approved = on === true;
      // Update first, then insert, like save: an upsert would need update on user_id, which the grant withholds.
      const upd = await client.from("voice_settings").update({ learn_from_approved }).eq("user_id", u).select("user_id");
      if (upd.error) throw fail("Voice setting save", upd.error);
      if (upd.data?.length) return;
      const ins = await client.from("voice_settings").insert({ user_id: u, learn_from_approved });
      if (!ins.error) return;
      if (ins.error.code !== "23505") throw fail("Voice setting save", ins.error);
      // Another tab inserted between our update and insert: update again.
      const again = await client.from("voice_settings").update({ learn_from_approved }).eq("user_id", u);
      if (again.error) throw fail("Voice setting save", again.error);
    },
    async getSettingsForExport(u) {
      requireUser(u);
      const { data, error } = await client.from("voice_settings").select("learn_from_approved,updated_at").eq("user_id", u).maybeSingle();
      if (error) throw fail("Voice setting read", error);
      return data ? { learnFromApproved: (data as { learn_from_approved: unknown }).learn_from_approved === true, updatedAt: iso((data as Row).updated_at) } : null;
    },
  };

  type InterviewRow = Row & { transcript: unknown; done: unknown };
  const toInterview = (r: InterviewRow): Interview => ({
    id: r.id as string,
    pipelineId: r.pipeline_id as number,
    transcript: toTurns(r.transcript),
    done: r.done === true,
    ...(r.feedback ? { feedback: r.feedback as string } : {}),
    createdAt: iso(r.created_at),
  });

  /**
   * Practice interviews (mock_interviews). Every write is guarded by turn_count, which the database keeps equal
   * to the transcript's length: the update matches only while the row still has the length the caller read and
   * is not done, so a racing tab gets INTERVIEW_CHANGED instead of silently overwriting the other tab's turn.
   */
  const interviewWrite = async (u: UserId, id: string, expected: number, turns: InterviewTurn[], finish?: { feedback: string }): Promise<Interview> => {
    requireUser(u);
    if (!UUID.test(id)) throw new Error("Interview not found.");
    if (!Number.isSafeInteger(expected) || expected < 0) throw new Error(INTERVIEW_CHANGED);
    if (finish) checkFeedback(finish.feedback);
    checkTurns(turns);
    const { data: cur, error: readError } = await client.from("mock_interviews").select("*").eq("user_id", u).eq("id", id).maybeSingle();
    if (readError) throw fail("Interview read", readError);
    if (!cur) throw new Error("Interview not found.");
    const row = toInterview(cur as InterviewRow);
    if (row.done) throw new Error(INTERVIEW_FINISHED);
    if ((cur as Row).turn_count !== expected || row.transcript.length !== expected) throw new Error(INTERVIEW_CHANGED);
    checkLength(expected + turns.length);
    const transcript = [...row.transcript, ...turns.map((t) => ({ role: t.role, text: t.text }))];
    const patch = { transcript, turn_count: transcript.length, ...(finish ? { done: true, feedback: finish.feedback } : {}) };
    const { data, error } = await client
      .from("mock_interviews")
      .update(patch)
      .eq("user_id", u)
      .eq("id", id)
      .eq("turn_count", expected)
      .eq("done", false)
      .select("*");
    if (error) throw fail(finish ? "Interview finish" : "Interview append", error);
    // No row matched: another tab saved a turn (or finished it) between our read and this write.
    if (!data?.[0]) throw new Error(INTERVIEW_CHANGED);
    return toInterview(data[0] as InterviewRow);
  };

  const interviews: InterviewStore = {
    async start(u, pipelineId) {
      requireUser(u);
      requireId(pipelineId);
      // transcript, turn_count, done and feedback take their column defaults: the grant lets a user insert no other value.
      const { data, error } = await client.from("mock_interviews").insert({ user_id: u, pipeline_id: pipelineId }).select("*").single();
      if (error) {
        // The composite foreign key only matches this user's own job rows.
        if (error.code === "23503") throw new Error(`Job ${pipelineId} not found.`);
        throw fail("Interview start", error);
      }
      return toInterview(data as InterviewRow);
    },
    append(u, id, expected, turns) {
      return interviewWrite(u, id, expected, turns);
    },
    finish(u, id, expected, turns, feedback) {
      return interviewWrite(u, id, expected, turns, { feedback });
    },
    async get(u, id) {
      requireUser(u);
      if (!UUID.test(id)) return null;
      const { data, error } = await client.from("mock_interviews").select("*").eq("user_id", u).eq("id", id).maybeSingle();
      if (error) throw fail("Interview read", error);
      return data ? toInterview(data as InterviewRow) : null;
    },
    async list(u, pipelineId) {
      requireUser(u);
      if (!Number.isSafeInteger(pipelineId) || pipelineId <= 0) return [];
      const rows = await fetchAll<InterviewRow>(
        (from, to) => client.from("mock_interviews").select("*").eq("user_id", u).eq("pipeline_id", pipelineId).order("created_at", { ascending: false }).order("id").range(from, to),
        (e) => fail("Interview list", e),
      );
      return rows.map(toInterview);
    },
    async listAll(u) {
      requireUser(u);
      const rows = await fetchAll<InterviewRow>(
        (from, to) => client.from("mock_interviews").select("*").eq("user_id", u).order("created_at").order("id").range(from, to),
        (e) => fail("Interview list", e),
      );
      return rows.map(toInterview);
    },
  };

  return { profile, pipeline, chats, notes, drafts, coverLetters, voice, interviews };
}
