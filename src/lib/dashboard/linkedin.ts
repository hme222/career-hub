import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

/**
 * LinkedIn has no personal analytics API, so exports are dropped into
 * data/linkedin/ as CSV and the newest one is read on every load.
 */

const DIR = path.join(process.cwd(), "data", "linkedin");

export type LinkedInExport = {
  file: string;
  modified: string;
  headers: string[];
  rows: string[][];
};

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (cell += '"'), i++;
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") (row.push(cell), (cell = ""));
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

export async function getLinkedInExport(): Promise<LinkedInExport | null> {
  let names: string[];
  try {
    names = (await readdir(DIR)).filter((n) => n.toLowerCase().endsWith(".csv"));
  } catch {
    return null;
  }
  const dated = await Promise.all(
    names.map(async (n) => ({ n, t: (await stat(path.join(DIR, n))).mtimeMs })),
  );
  const newest = dated.sort((a, b) => b.t - a.t)[0];
  if (!newest) return null;
  const parsed = parseCsv((await readFile(path.join(DIR, newest.n), "utf8")).replace(/^﻿/, ""));
  const [headers = [], ...rows] = parsed;
  return {
    file: newest.n,
    modified: new Date(newest.t).toISOString(),
    headers,
    rows: rows.slice(0, 25),
  };
}
