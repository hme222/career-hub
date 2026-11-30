"use server";

import { revalidatePath } from "next/cache";
import { field } from "@/lib/hosted/form";
import { MAX_VOICE_CHARS } from "@/lib/stores/types";
import { hostedContext } from "../deps";

/**
 * Writing voice: a sample of the friend's own writing, used only to match the tone of her drafts, and the
 * "learn from approved drafts" setting. The user id always comes from the session (requireUser, via
 * hostedContext), never from the form; the only keys read are `sample` and `learn`. No action here calls the
 * model or touches the spend cap.
 *
 * Choice: saving an empty (or blank) sample means remove, since there is nothing to keep. A sample over
 * MAX_VOICE_CHARS throws "Value for sample is too long." (the field name, never the text).
 */

export type VoiceFormState = { status?: "saved" | "removed"; message?: string } | null;

export async function saveVoice(_prev: VoiceFormState, formData: FormData): Promise<VoiceFormState> {
  const { user, stores } = await hostedContext();
  // field() trims and throws, naming the key only, over the limit.
  const sample = field(formData, "sample", MAX_VOICE_CHARS) ?? "";
  if (!sample) {
    await stores.voice.remove(user.id);
    revalidatePath("/h/account");
    return { status: "removed" };
  }
  await stores.voice.save(user.id, sample);
  revalidatePath("/h/account");
  return { status: "saved" };
}

// A form action receives (previous state, form data); neither is needed: the user comes from the session.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function removeVoice(_prev: VoiceFormState, ..._ignored: [FormData?]): Promise<VoiceFormState> {
  const { user, stores } = await hostedContext();
  await stores.voice.remove(user.id);
  revalidatePath("/h/account");
  return { status: "removed" };
}

export type LearnFormState = { status?: "learn-on" | "learn-off"; message?: string } | null;

/**
 * Turns "learn from approved drafts" on or off for the session user. Only the exact value "on" in `learn` turns
 * it on; anything else (missing, "off", or any other text) turns it off.
 */
export async function setLearnFromApproved(_prev: LearnFormState, formData: FormData): Promise<LearnFormState> {
  const { user, stores } = await hostedContext();
  const on = formData.get("learn") === "on";
  await stores.voice.setLearn(user.id, on);
  revalidatePath("/h/account");
  return { status: on ? "learn-on" : "learn-off" };
}
