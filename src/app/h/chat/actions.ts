"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Turn } from "@/lib/ai/ask-claude";
import { askFriend, FRIEND_SYSTEM, friendRequestText, MAX_FRIEND_OUTPUT_TOKENS } from "@/lib/ai/ask-friend";
import { AI_OFF_MESSAGE } from "@/lib/hosted/chat-copy";
import { capConfig, capDeps, estimateCents, withAiBudget } from "@/lib/hosted/cap";
import { field } from "@/lib/hosted/form";
import { emptyProfile, missingProfileFields } from "@/lib/hosted/profile";
import { usageClient } from "@/lib/hosted/usage-client";
import { buildFriendSnapshot } from "@/lib/hosted/snapshot";
import { hostedContext, todayIso } from "../deps";

/**
 * "Ask your hub". The user id comes from the session; the caps come from server config
 * (capConfig), never from input. Allow-listed keys: question and chatId (a chat is only found
 * among the signed-in user's own chats). The answer goes through withAiBudget, so nothing is sent
 * to Anthropic unless the user's reservation succeeds. With the default caps of 0, AI is off.
 */

export type ChatState = { message?: string } | null;

export async function askHub(_prev: ChatState, formData: FormData): Promise<ChatState> {
  const { user, stores } = await hostedContext();
  const question = field(formData, "question");
  const chatId = field(formData, "chatId");
  if (!question) return { message: "Type a question first." };

  const caps = capConfig();
  if (caps.perUserCents <= 0 || caps.ceilingCents <= 0) return { message: AI_OFF_MESSAGE };

  const [profile, pipeline, chat] = await Promise.all([
    stores.profile.get(user.id),
    stores.pipeline.list(user.id),
    chatId ? stores.chats.get(user.id, chatId) : Promise.resolve(null),
  ]);
  const snapshotJson = JSON.stringify(
    buildFriendSnapshot({ today: todayIso(), pipeline, missingProfileFields: missingProfileFields(profile ?? emptyProfile(user.email)) }),
  );
  const history: Turn[] = (chat?.turns ?? []).map((t) => ({ q: t.question, a: t.lines.join("\n") }));
  const request = { question, history, snapshotJson };
  // Sized from the exact (escaped, cut) messages that will be sent, plus the system prompt.
  const estimate = estimateCents(FRIEND_SYSTEM + friendRequestText(request), MAX_FRIEND_OUTPUT_TOKENS);

  const budget = await withAiBudget(() => capDeps(usageClient(), user.id), estimate, async () => {
    const r = await askFriend(request);
    // Any response Anthropic returned is billed, refusals and empty replies included: settle to its cost (or the
    // reservation if usage is unknown). Release in full (0) only when no response arrived (thrown or connection error).
    return { result: r, actualCents: r.actualCents ?? (r.ok || r.billed ? estimate : 0) };
  });
  if (!budget.ok) return { message: budget.message };
  const answer = budget.value;
  if (!answer.ok) return { message: answer.message };

  const savedId = await stores.chats.append(user.id, chat ? chat.id : null, {
    question,
    lines: answer.text.split("\n"),
    source: "claude",
    cost: answer.costLabel,
  });
  revalidatePath("/h/chat");
  redirect(`/h/chat?chat=${savedId}`);
}
