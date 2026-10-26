import { chmodSync, closeSync, mkdirSync, openSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PIPELINE_STAGES, type PipelineRecord } from "./types";

/**
 * Private job pipeline in a local SQLite file shared by the hub and the MCP
 * server (two processes). WAL plus a busy timeout let them read and write at
 * once. All values are bound parameters; column names come from COLUMNS only.
 */

export const DEFAULT_JOBS_PATH = path.join(process.cwd(), ".data", "jobs.sqlite");

type Input = Omit<PipelineRecord, "id" | "createdAt">;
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
  notes: "notes",
};
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function validate(p: Patch): void {
  if (p.stage !== undefined && !PIPELINE_STAGES.includes(p.stage)) {
    throw new Error(`Unknown stage: expected one of ${PIPELINE_STAGES.join(", ")}.`);
  }
  for (const k of ["appliedOn", "nextFollowUp"] as const) {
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
    notes: opt(r.notes),
    createdAt: r.created_at as string,
  };
}

export type Pipeline = {
  add(input: Input): PipelineRecord;
  update(id: number, patch: Patch): PipelineRecord;
  list(filter?: { stage?: PipelineRecord["stage"] }): PipelineRecord[];
  dueFollowUps(today: string): PipelineRecord[];
  close(): void;
};

export function openPipeline(file: string = DEFAULT_JOBS_PATH): Pipeline {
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
    applied_on TEXT, next_follow_up TEXT, notes TEXT,
    created_at TEXT NOT NULL
  )`);

  const byId = (id: number): PipelineRecord | undefined => {
    const row = db.prepare("SELECT * FROM jobs WHERE id = ?").get(id) as Row | undefined;
    return row && toRecord(row);
  };

  return {
    add(input) {
      validate(input);
      const keys = Object.keys(COLUMNS) as (keyof Input)[];
      const sql = `INSERT INTO jobs (${keys.map((k) => COLUMNS[k]).join(", ")}, created_at) VALUES (${keys.map(() => "?").join(", ")}, ?)`;
      const res = db.prepare(sql).run(...keys.map((k) => input[k] ?? null), new Date().toISOString());
      return byId(Number(res.lastInsertRowid))!;
    },
    update(id, patch) {
      validate(patch);
      const keys = (Object.keys(patch) as (keyof Input)[]).filter((k) => k in COLUMNS);
      if (keys.length) {
        const sql = `UPDATE jobs SET ${keys.map((k) => `${COLUMNS[k]} = ?`).join(", ")} WHERE id = ?`;
        db.prepare(sql).run(...keys.map((k) => patch[k] ?? null), id);
      }
      const rec = byId(id);
      if (!rec) throw new Error(`Job ${id} not found.`);
      return rec;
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
    close() {
      db.close();
    },
  };
}
