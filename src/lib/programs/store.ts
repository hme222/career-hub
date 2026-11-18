import { randomUUID } from "node:crypto";
import { chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { PROGRAM_STAGES, type Program, type ProgramInput } from "./types";

export * from "./types";

/**
 * Your own list of graduate and certificate programs, with your notes.
 * Lives only in .data/programs.json on this Mac (owner-only file mode). It is
 * never part of what the Ask bot is sent.
 */

const FILE = path.join(process.cwd(), ".data", "programs.json");
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** "2027-02-01 Financial aid deadline", one per line, to dates. A line that does not start with a date is an error, not silently dropped. */
export function parseDates(text: string): { date: string; label: string }[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const m = l.match(/^(\d{4}-\d{2}-\d{2})\s+(.{1,80})$/);
      if (!m) throw new Error(`Write each extra date as 2027-02-01 and a short label. Not understood: "${l.slice(0, 40)}"`);
      return { date: m[1], label: m[2].trim() };
    })
    .slice(0, 12);
}

export function clean(input: Partial<ProgramInput>): ProgramInput {
  const school = (input.school ?? "").trim().slice(0, 120);
  const program = (input.program ?? "").trim().slice(0, 160);
  if (!school) throw new Error("Add the school's name.");
  const stage = input.stage ?? "researching";
  if (!PROGRAM_STAGES.includes(stage)) throw new Error("Unknown stage.");
  const deadline = (input.deadline ?? "").trim();
  if (deadline && !ISO_DATE.test(deadline)) throw new Error("The deadline must be a date.");
  const url = (input.url ?? "").trim().slice(0, 500);
  if (url && !/^https?:\/\//i.test(url)) throw new Error("The link must start with http or https.");
  const dates = (input.dates ?? []).filter((d) => ISO_DATE.test(d.date) && d.label.trim()).slice(0, 12);
  return { school, program, stage, deadline, url, dates, notes: (input.notes ?? "").slice(0, 4000) };
}

export async function loadPrograms(file = FILE): Promise<Program[]> {
  try {
    const rows: Program[] = JSON.parse(await readFile(file, "utf8"));
    return Array.isArray(rows) ? rows.map((r) => ({ ...r, dates: r.dates ?? [] })) : [];
  } catch {
    return [];
  }
}

async function save(rows: Program[], file: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, JSON.stringify(rows, null, 2), { mode: 0o600 });
  await rename(tmp, file);
  await chmod(file, 0o600);
}

export async function addProgram(input: Partial<ProgramInput>, now = new Date(), file = FILE): Promise<Program> {
  const rows = await loadPrograms(file);
  const p: Program = { ...clean(input), id: randomUUID(), createdAt: now.toISOString(), updatedAt: now.toISOString() };
  await save([...rows, p], file);
  return p;
}

export async function updateProgram(id: string, input: Partial<ProgramInput>, now = new Date(), file = FILE): Promise<Program> {
  const rows = await loadPrograms(file);
  const i = rows.findIndex((r) => r.id === id);
  if (i < 0) throw new Error("That program is not in your list.");
  rows[i] = { ...rows[i], ...clean({ ...rows[i], ...input }), updatedAt: now.toISOString() };
  await save(rows, file);
  return rows[i];
}

export async function removeProgram(id: string, file = FILE): Promise<void> {
  const rows = await loadPrograms(file);
  await save(rows.filter((r) => r.id !== id), file);
}

/** Lowercase letters and digits only, so "N.Y.U." and "nyu" meet. */
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Does an email thread's school label (from the sender's address, such as "SVA" or "Bentley") belong to this program? */
export function matchesSchool(program: Pick<Program, "school">, label: string): boolean {
  const a = norm(program.school);
  const b = norm(label);
  if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;
  // an acronym of the school's words: "School of Visual Arts" and "SVA"
  const initials = program.school.split(/[^A-Za-z]+/).filter((w) => w && !/^(of|the|and|at|for)$/i.test(w)).map((w) => w[0]).join("").toLowerCase();
  return initials.length >= 2 && initials === b;
}
