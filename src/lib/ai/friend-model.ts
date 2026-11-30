import Anthropic from "@anthropic-ai/sdk";
import { INPUT_PER_M, OUTPUT_PER_M } from "./ask-claude";

/**
 * The one place hosted features call Claude on the owner's key: model, request options, cost maths,
 * refusal and empty-reply detection, and error-message mapping. Read-only: no tools. Callers pass the
 * system prompt, the messages, and decide their own wording for refusals and empty replies.
 *
 * Settle rule the callers rely on: any result with `billed: true` returned a response from Anthropic,
 * so the cap settles it at `actualCents` (or the full reservation when that is undefined). Only an
 * `error` result (connection, rate limit, API error, anything thrown) settles 0.
 */

// A cheaper model may fit the monthly cap better; that is Hillary's call.
export const FRIEND_MODEL = "claude-opus-5-5";

export type FriendClient = Pick<Anthropic, "beta">;

/** Pasted text must not be able to close the data block: escape every "<" (still valid JSON). */
export const escapeData = (json: string): string => json.replace(/</g, "\\u003c");

export type FriendModelResult =
  | { ok: true; text: string; actualCents: number | undefined; dollars: number | undefined }
  | { ok: false; kind: "refusal"; actualCents: number | undefined; billed: true }
  | { ok: false; kind: "empty"; actualCents: number | undefined; billed: true }
  | { ok: false; kind: "error"; message: string };

/**
 * No retries: the cap reserves one worst-case request, so the SDK must never send a second one. No
 * server-side fallback model either: a refusal comes back as the billed refusal result, never as a
 * second model's (separately billed) answer.
 */
export function newFriendClient(): FriendClient {
  return new Anthropic({ maxRetries: 0, timeout: 60_000 });
}

export async function callFriendModel(
  opts: { system: string; messages: Anthropic.Beta.BetaMessageParam[]; maxTokens: number },
  client: FriendClient = newFriendClient(),
): Promise<FriendModelResult> {
  try {
    const response = await client.beta.messages.create({
      model: FRIEND_MODEL,
      max_tokens: opts.maxTokens,
      output_config: { effort: "low" },
      system: opts.system,
      messages: opts.messages,
    });
    const u = response.usage as { input_tokens?: number; output_tokens?: number } | undefined;
    const dollars =
      u && typeof u.input_tokens === "number" && typeof u.output_tokens === "number"
        ? (u.input_tokens * INPUT_PER_M + u.output_tokens * OUTPUT_PER_M) / 1_000_000
        : undefined;
    const actualCents = dollars === undefined ? undefined : dollars * 100;
    if (response.stop_reason === "refusal") return { ok: false, kind: "refusal", actualCents, billed: true };
    const text = response.content
      .flatMap((b) => (b.type === "text" ? [b.text] : []))
      .join("\n")
      .trim();
    if (!text) return { ok: false, kind: "empty", actualCents, billed: true };
    return { ok: true, text, actualCents, dollars };
  } catch (e) {
    if (e instanceof Anthropic.RateLimitError) return { ok: false, kind: "error", message: "Anthropic is rate limiting right now. Try again in a minute." };
    if (e instanceof Anthropic.APIConnectionError) return { ok: false, kind: "error", message: "Could not reach Anthropic. Try again shortly." };
    if (e instanceof Anthropic.APIError) return { ok: false, kind: "error", message: `Anthropic returned an error (${e.status ?? "no status"}).` };
    return { ok: false, kind: "error", message: "Something went wrong asking Claude." };
  }
}
