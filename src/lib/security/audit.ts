import { appendFile, chmod, mkdir, readFile } from "node:fs/promises";
import path from "node:path";

/**
 * Value-free audit trail of what the agent did and where. The entry type has no
 * field that can carry a profile value; labels are length-limited and stripped
 * of line breaks so a hostile form cannot forge or flood log lines.
 */

export const DEFAULT_AUDIT_PATH = path.join(process.cwd(), ".data", "audit.log");

export type AuditInput = {
  tool: string;
  fields?: string[];
  domain?: string;
  outcome: "ok" | "blocked" | "error";
};
export type AuditEntry = AuditInput & { at: string };

const MAX_LABEL = 80;
const MAX_DOMAIN = 253;
const REDACTED = "[redacted-label]";

function cleanLabel(l: string): string {
  return l.length > MAX_LABEL || /[\r\n]/.test(l) ? REDACTED : l;
}

export async function logToolCall(entry: AuditInput, file: string = DEFAULT_AUDIT_PATH): Promise<void> {
  const safe: AuditEntry = {
    at: new Date().toISOString(),
    tool: /^[a-z0-9_]{1,64}$/.test(entry.tool) ? entry.tool : "invalid-tool-name",
    outcome: entry.outcome,
  };
  if (entry.fields) safe.fields = entry.fields.map(cleanLabel);
  if (entry.domain) safe.domain = entry.domain.slice(0, MAX_DOMAIN).replace(/[\r\n]/g, "");
  await mkdir(path.dirname(file), { recursive: true });
  await appendFile(file, `${JSON.stringify(safe)}\n`, { mode: 0o600 });
  await chmod(file, 0o600);
}

export async function readAudit(limit: number, file: string = DEFAULT_AUDIT_PATH): Promise<AuditEntry[]> {
  let raw: string;
  try {
    raw = await readFile(file, "utf8");
  } catch {
    return [];
  }
  const entries: AuditEntry[] = [];
  for (const line of raw.split("\n")) {
    if (!line) continue;
    try {
      entries.push(JSON.parse(line));
    } catch {
      /* skip damaged line */
    }
  }
  return entries.slice(-limit);
}
