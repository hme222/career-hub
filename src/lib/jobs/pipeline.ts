import { chmodSync, closeSync, mkdirSync, openSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { addDays, FOLLOW_UP_DAYS, REPLIED_STAGES, STALE_DAYS, STALE_STAGES } from "./constants";
import { jobKey } from "./job-key";
import { PIPELINE_STAGES, type PipelineRecord } from "./types";

/**
 * Private job pipeline in a local SQLite file shared by the hub and the MCP
 * server (two processes). WAL plus a busy timeout let them read and write at
 * once. All values are bound parameters; column names come from COLUMNS only.
 */

export const DEFAULT_JOBS_PATH = path.join(process.cwd(), ".data", "jobs.sqlite");

export { FOLLOW_UP_DAYS, STALE_DAYS, STALE_STAGES };

type Input = Omit<PipelineRecord, "id" | "createdAt" | "updatedAt" | "jobKey">;
export type PipelineInput = Input;
type Patch = Partial<Input>;

const COLUMNS: Record<keyof Input, string> = {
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
  postedOn: "posted_on",
  repliedOn: "replied_on",
  notes: "notes",
};
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function validate(p: Patch): void {
  if (p.stage !== undefined && !PIPELINE_STAGES.includes(p.stage)) {
    throw new Error(`Unknown stage: expected one of ${PIPELINE_STAGES.join(", ")}.`);
  }
  for (const k of ["appliedOn", "nextFollowUp", "postedOn", "repliedOn"] as const) {
    const v = p[k];
    if (v !== undefined && !ISO_DATE.test(v)) throw new Error(`${k} must be an ISO date (YYYY-MM-DD).`);
  }
}

type Row = Record<string, string | number | null>;
function toRecord(r: Row): PipelineRecord {
  const opt = (v: string | number | null) => (v === null ? undefined : (v as string));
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
    postedOn: opt(r.posted_on),
    repliedOn: opt(r.replied_on),
    notes: opt(r.notes),
    jobKey: (r.job_key ?? "") as string,
    createdAt: r.created_at as string,
    updatedAt: (r.updated_at ?? r.created_at) as string,
  };
}

export type Pipeline = {
  add(input: Input): PipelineRecord;
  update(id: number, patch: Patch): PipelineRecord;
  list(filter?: { stage?: PipelineRecord["stage"] }): PipelineRecord[];
  dueFollowUps(today: string): PipelineRecord[];
  /** Open applications (applied, replied, interview) with no change for `days` days. */
  stale(today: string, days?: number): PipelineRecord[];
  /** The stored record for the same posting, however it is cased or spaced. */
  findByKey(q: { company: string; title: string; url?: string }): PipelineRecord | undefined;
  close(): void;
};

function migrate(db: DatabaseSync): void {
  const cols = (db.prepare("PRAGMA table_info(jobs)").all() as { name: string }[]).map((c) => c.name);
  for (const [name, type] of [["job_key", "TEXT"], ["updated_at", "TEXT"], ["posted_on", "TEXT"], ["replied_on", "TEXT"]] as const) {
    if (cols.includes(name)) continue;
    try {
      db.exec(`ALTER TABLE jobs ADD COLUMN ${name} ${type}`);
    } catch (e) {
      // another process added it first
      if (!/duplicate column/i.test(String((e as Error).message))) throw e;
    }
  }
  db.exec("UPDATE jobs SET updated_at = created_at WHERE updated_at IS NULL");
  const rows = db.prepare("SELECT id, company, title, posting_url FROM jobs WHERE job_key IS NULL").all() as Row[];
  const set = db.prepare("UPDATE jobs SET job_key = ? WHERE id = ?");
  for (const r of rows) {
    set.run(jobKey({ company: r.company as string, title: r.title as string, url: r.posting_url as string }), r.id as number);
  }
  db.exec("CREATE INDEX IF NOT EXISTS jobs_job_key ON jobs (job_key)");
}

export function openPipeline(file: string = DEFAULT_JOBS_PATH, opts: { now?: () => Date } = {}): Pipeline {
  const now = opts.now ?? (() => new Date());
  mkdirSync(path.dirname(file), { recursive: true });
  closeSync(openSync(file, "a", 0o600));
  chmodSync(file, 0o600);
  const db = new DatabaseSync(file);
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec("PRAGMA journal_mode = WAL");
  db.exec(`CREATE TABLE IF NOT EXISTS jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL, company TEXT NOT NULL, employer_domain TEXT NOT NULL,
    posting_url TEXT NOT NULL, description TEXT, source TEXT NOT NULL, stage TEXT NOT NULL,
    contact_name TEXT, contact_relationship TEXT, referral_status TEXT,
    applied_on TEXT, next_follow_up TEXT, posted_on TEXT, replied_on TEXT, notes TEXT,
    created_at TEXT NOT NULL
  )`);
  migrate(db);

  const byId = (id: number): PipelineRecord | undefined => {
    const row = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as Row | undefined;
    return row && toRecord(row);
  };

  return {
    add(input) {
      validate(input);
      const keys = Object.keys(COLUMNS) as (keyof Input)[];
      const stamp = now().toISOString();
      const key = jobKey({ company: input.company, title: input.title, url: input.postingUrl });
      const sql = `INSERT INTO jobs (${keys.map((k) => COLUMNS[k]).join(", ")}, job_key, created_at, updated_at) VALUES (${keys.map(() => "?").join(", ")}, ?, ?, ?)`;
      const res = db.prepare(sql).run(...keys.map((k) => input[k] ?? null), key, stamp, stamp);
      return byId(Number(res.lastInsertRowid))!;
    },
    update(id, patch) {
      validate(patch);
      const current = byId(id);
      if (!current) throw new Error(`Job ${id} not found.`);
      const effective: Patch = { ...patch };
      if (patch.stage === "applied" && current.nextFollowUp === undefined && patch.nextFollowUp === undefined) {
        const applied = patch.appliedOn ?? current.appliedOn ?? now().toISOString().slice(0, 10);
        if (patch.appliedOn === undefined && current.appliedOn === undefined) effective.appliedOn = applied;
        effective.nextFollowUp = addDays(applied, FOLLOW_UP_DAYS);
      }
      // The first move into a replied stage records the reply date. It is a fact, so closing the job later keeps it.
      if (patch.stage && REPLIED_STAGES.includes(patch.stage) && current.repliedOn === undefined && patch.repliedOn === undefined) {
        effective.repliedOn = now().toISOString().slice(0, 10);
      }
      const keys = (Object.keys(effective) as (keyof Input)[]).filter((k) => Object.hasOwn(COLUMNS, k));
      const sets = [...keys.map((k) => `${COLUMNS[k]} = ?`), "updated_at = ?"];
      db.prepare(`UPDATE jobs SET ${sets.join(", ")} WHERE id = ?`).run(
        ...keys.map((k) => effective[k] ?? null),
        now().toISOString(),
        id,
      );
      return byId(id)!;
    },
    list(filter) {
      const rows = (
        filter?.stage
          ? db.prepare("SELECT * FROM jobs WHERE stage = ? ORDER BY id").all(filter.stage)
          : db.prepare("SELECT * FROM jobs ORDER BY id").all()
      ) as Row[];
      return rows.map(toRecord);
    },
    dueFollowUps(today) {
      const rows = db
        .prepare("SELECT * FROM jobs WHERE next_follow_up IS NOT NULL AND next_follow_up <= ? AND stage != 'closed' ORDER BY next_follow_up, id")
        .all(today) as Row[];
      return rows.map(toRecord);
    },
    stale(today, days = STALE_DAYS) {
      const cutoff = addDays(today, -days);
      const rows = db
        .prepare(`SELECT * FROM jobs WHERE stage IN (${STALE_STAGES.map(() => "?").join(", ")}) AND substr(updated_at, 1, 10) <= ? ORDER BY updated_at, id`)
        .all(...STALE_STAGES, cutoff) as Row[];
      return rows.map(toRecord);
    },
    findByKey(q) {
      const row = db.prepare("SELECT * FROM jobs WHERE job_key = ? ORDER BY id LIMIT 1").get(jobKey(q)) as Row | undefined;
      return row && toRecord(row);
    },
    close() {
      db.close();
    },
  };
}
