import Anthropic from "@anthropic-ai/sdk";

/**
 * Makes the search understand what you mean: Claude lists words and phrases
 * that mean the same as your search ("telehealth" also means "virtual care",
 * "remote visits"), and the local search looks for those too. Only the text
 * you typed is sent. No job, email, note or chat text goes with it, and the
 * answer is treated as plain words, never as instructions.
 */

export const EXPAND_MODEL = "claude-haiku-5-5";

const SYSTEM = `You help a search box understand meaning. Given a short job-search query, reply with a JSON array of up to 8 other words or short phrases a relevant document might use for the same idea: synonyms, closely related terms, alternative job titles, common abbreviations. Lower case. No explanations, no markdown, only the JSON array. If the query is not a topic to search for, reply [].`;

/** Plain words only: letters, digits, spaces, hyphens, plus, hash; at most 8 terms of 40 characters. */
export function parseTerms(text: string): string[] {
  const m = text.match(/\[[\s\S]*\]/);
  if (!m) return [];
  let raw: unknown;
  try {
    raw = JSON.parse(m[0]);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const t of raw) {
    if (typeof t !== "string") continue;
    const w = t.toLowerCase().replace(/[^a-z0-9+#\- ]/g, " ").replace(/\s+/g, " ").trim();
    if (w.length >= 2 && w.length <= 40 && !out.includes(w)) out.push(w);
    if (out.length === 8) break;
  }
  return out;
}

/** Related terms for the query from Claude, or [] if Claude is off, fails or declines. */
export async function expandQuery(query: string): Promise<string[]> {
  if (!process.env.ANTHROPIC_API_KEY) return [];
  const client = new Anthropic({ maxRetries: 0, timeout: 15_000 });
  try {
    const r = await client.messages.create({
      model: EXPAND_MODEL,
      max_tokens: 200,
      system: SYSTEM,
      messages: [{ role: "user", content: `Query: ${query.slice(0, 200)}` }],
    });
    return parseTerms(r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join(" "));
  } catch {
    return [];
  }
}
