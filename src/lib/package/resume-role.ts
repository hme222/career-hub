import "server-only";

/**
 * The resume side of "Draft my package". The resume text is Hillary's and approved (BASE in build_role_resumes.py).
 * A drafted role may change only the section order and which of her existing skills are listed, and only to items
 * that already exist in BASE or her profile. Headline and summary are never model-written.
 */

export type Base = { order: string[]; research: string[]; tools: string[] };
export type Override = { order?: string[]; skills_research?: string; skills_tools?: string };

/** Split a comma list on commas that are not inside parentheses, so "accessibility (WCAG 2.2 AA, VoiceOver)" stays one item. */
export function splitTopLevel(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  out.push(cur.trim());
  return out.filter(Boolean);
}

const unescapePy = (s: string) => s.replace(/\\(.)/g, "$1");

/** Reads order and the two skill lists from the BASE dict in the script's text. Reads only; the script is never run for this. */
export function baseFromScript(src: string): Base | null {
  const start = src.indexOf("BASE = {");
  if (start < 0) return null;
  const end = src.indexOf("\n}", start);
  const block = src.slice(start, end < 0 ? undefined : end);
  const str = (key: string) => block.match(new RegExp(`'${key}':\\s*'((?:[^'\\\\]|\\\\.)*)'`))?.[1];
  const research = str("skills_research");
  const tools = str("skills_tools");
  const order = block.match(/'order':\s*\[([^\]]*)\]/)?.[1];
  if (research === undefined || tools === undefined || order === undefined) return null;
  const items = [...order.matchAll(/'([^']+)'/g)].map((m) => m[1]);
  if (!items.length) return null;
  return { order: items, research: splitTopLevel(unescapePy(research)), tools: splitTopLevel(unescapePy(tools)) };
}

const isStrings = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

function pick(raw: unknown, pool: string[]): string | undefined {
  if (!isStrings(raw)) return undefined;
  const canon = new Map(pool.map((p) => [p.toLowerCase(), p]));
  const seen = new Set<string>();
  const out: string[] = [];
  for (const r of raw) {
    const c = canon.get(r.trim().toLowerCase());
    if (c && !seen.has(c)) {
      seen.add(c);
      out.push(c);
    }
  }
  return out.length ? out.join(", ") : undefined;
}

/** Only `order` (an exact permutation of BASE's) and the two skill lists (subsets of BASE and profile skills). Anything else is dropped. */
export function buildOverride(raw: unknown, base: Base | null, profileSkills: string[]): Override {
  if (!base || typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const r = raw as Record<string, unknown>;
  const out: Override = {};
  const order = r.order;
  if (isStrings(order) && order.length === base.order.length && new Set(order).size === order.length && order.every((o) => base.order.includes(o))) out.order = order;
  const mine = profileSkills.map((s) => s.trim()).filter((s) => s && splitTopLevel(s).length === 1);
  const research = pick(r.skills_research, [...base.research, ...mine]);
  const tools = pick(r.skills_tools, [...base.tools, ...mine]);
  if (research) out.skills_research = research;
  if (tools) out.skills_tools = tools;
  return out;
}

export type RoleJson = { file: string; ref: string; note: string; override: Override };

export function buildRoleJson(o: { file: string; ref: string; company: string; title: string; override: Override }): RoleJson {
  const note = [o.company, o.title].map((s) => s.trim()).filter(Boolean).join(", ").replace(/—/g, "").replace(/\s+/g, " ").trim().slice(0, 120);
  return { file: o.file, ref: o.ref, note, override: o.override };
}
