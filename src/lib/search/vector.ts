/**
 * Vector search over your own hub data, built here with no outside service.
 * Every document becomes a TF-IDF vector (a weighted count of its words and
 * two-word phrases, normalised), and a question becomes a vector the same way;
 * results are ranked by cosine similarity. A small list of related terms
 * (research and researcher, health and clinical) widens the question a little
 * so a match does not depend on one exact word. Nothing leaves this Mac.
 */

export type DocKind = "job" | "pipeline" | "program" | "chat" | "mail";

export type Doc = {
  id: string;
  kind: DocKind;
  title: string;
  /** A second line such as the company or school. */
  sub?: string;
  text: string;
  url?: string;
  /** Your own notes, chats and email: shown to you here, never sent to Claude. */
  private: boolean;
  /** About a job you already applied to (or that was closed): hidden from results unless you ask about applications. */
  sent?: boolean;
};

export type Hit = { doc: Doc; score: number; terms: string[] };

const STOP = new Set(
  "a an and are as at be by for from has have i in is it its of on or our that the their this to was we were will with you your my me about any all can do does into more most not other out so some such than then there these they those up us what when where which who why would also been being but if just like may might must need no one only over per same should very via within without how".split(" "),
);

/** Words that mean nearly the same thing in this search, so one finds the other. */
const RELATED: Record<string, string[]> = {
  research: ["researcher", "usability", "interview", "study"],
  researcher: ["research", "usability", "study"],
  usability: ["research", "testing"],
  design: ["designer", "ux", "ui", "product"],
  designer: ["design", "ux", "ui"],
  ux: ["design", "usability", "experience", "hci"],
  hci: ["ux", "human", "computer", "interaction"],
  health: ["healthcare", "clinical", "medical", "patient", "hospital"],
  healthcare: ["health", "clinical", "medical", "patient", "hospital"],
  clinical: ["health", "healthcare", "medical", "patient"],
  patient: ["health", "healthcare", "clinical"],
  remote: ["wfh", "distributed", "anywhere"],
  junior: ["entry", "associate", "early"],
  entry: ["junior", "associate", "early"],
  senior: ["lead", "principal", "staff"],
  deadline: ["due", "apply", "application"],
  program: ["master", "graduate", "degree", "mfa", "ms"],
  graduate: ["master", "program", "degree", "mfa"],
  master: ["graduate", "program", "degree"],
  salary: ["pay", "compensation", "range"],
  pay: ["salary", "compensation"],
  interview: ["screen", "call", "recruiter"],
  rejected: ["rejection", "unfortunately", "declined"],
};

function stem(w: string): string {
  if (w.length > 5 && w.endsWith("ies")) return `${w.slice(0, -3)}y`;
  if (w.length > 5 && w.endsWith("ing")) return w.slice(0, -3);
  if (w.length > 4 && w.endsWith("ed")) return w.slice(0, -2);
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
  return w;
}

/** Words and two-word phrases, lower case, without filler words. */
export function tokens(text: string): string[] {
  const words = text
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, " ")
    .split(/[^a-z0-9+#]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);
  const out = [...words];
  for (let i = 0; i + 1 < words.length; i++) out.push(`${words[i]} ${words[i + 1]}`);
  return out;
}

type Vec = Map<string, number>;

export type Index = { docs: Doc[]; vecs: Vec[]; idf: Map<string, number> };

const norm = (v: Vec): Vec => {
  let s = 0;
  for (const x of v.values()) s += x * x;
  const d = Math.sqrt(s) || 1;
  for (const [k, x] of v) v.set(k, x / d);
  return v;
};

function weigh(toks: string[], idf: Map<string, number>): Vec {
  const tf = new Map<string, number>();
  for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
  const v: Vec = new Map();
  for (const [t, n] of tf) v.set(t, (1 + Math.log(n)) * (idf.get(t) ?? 1));
  return norm(v);
}

export function buildIndex(docs: Doc[]): Index {
  // The title counts three times so a name outweighs a passing mention.
  const toks = docs.map((d) => tokens(`${d.title} ${d.title} ${d.title} ${d.sub ?? ""} ${d.text}`));
  const df = new Map<string, number>();
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = new Map<string, number>();
  for (const [w, n] of df) idf.set(w, Math.log((docs.length + 1) / (n + 1)) + 1);
  return { docs, vecs: toks.map((t) => weigh(t, idf)), idf };
}

/** The question as a vector: its own words at full weight, related words at half. */
function queryVector(q: string, idf: Map<string, number>): { vec: Vec; words: string[] } {
  const base = tokens(q);
  const extra = base.flatMap((t) => RELATED[t] ?? []).map(stem);
  const v = weigh(base, idf);
  const e = weigh(extra, idf);
  for (const [k, x] of e) v.set(k, (v.get(k) ?? 0) + 0.5 * x);
  return { vec: norm(v), words: [...new Set(base.filter((t) => !t.includes(" ")))] };
}

export function search(index: Index, query: string, opts: { limit?: number; kinds?: DocKind[]; minScore?: number; skip?: (d: Doc) => boolean } = {}): Hit[] {
  const { vec, words } = queryVector(query, index.idf);
  if (!vec.size) return [];
  const hits: Hit[] = [];
  index.docs.forEach((doc, i) => {
    if (opts.kinds && !opts.kinds.includes(doc.kind)) return;
    if (opts.skip?.(doc)) return;
    let score = 0;
    const dv = index.vecs[i];
    const [small, big] = vec.size < dv.size ? [vec, dv] : [dv, vec];
    for (const [k, x] of small) score += x * (big.get(k) ?? 0);
    if (score < (opts.minScore ?? 0.04)) return;
    const matched = words.filter((w) => dv.has(w)).slice(0, 4);
    hits.push({ doc, score, terms: matched });
  });
  return hits.toSorted((a, b) => b.score - a.score).slice(0, opts.limit ?? 8);
}

/** "search: remote healthcare research", "find jobs about telehealth" and "/search ..." are search prompts. Returns the thing to search for, or null. */
export function searchPrompt(question: string): string | null {
  const m = question.trim().match(/^(?:\/search|search(?: my (?:hub|data|jobs))?(?: for)?|vector search(?: for)?|find(?: me)?|look (?:for|up)|show me)\b[\s:,-]*(.+)$/i);
  const q = m?.[1]?.trim();
  return q && q.length >= 2 ? q : null;
}

/** Words that mean you are looking for jobs you already sent. Without one, those are left out of results. */
export function asksAboutApplications(query: string): boolean {
  return /\b(appl(y|ied|ies|ication|ications)|sent|reject(ed|ion|ions)?|closed|repl(y|ied|ies)|interview(s|ed)?|offer(s|ed)?|pipeline|status|ghost(ed)?|waiting|declined)\b/i.test(query);
}
