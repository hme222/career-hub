"use server";

import { revalidatePath } from "next/cache";
import { applyProfileForm, emptyProfile } from "@/lib/hosted/profile";
import { hostedContext } from "../deps";

/**
 * Server Actions are reachable by direct POST, so each one calls requireUser() first (inside
 * hostedContext) and takes the user id from the session only. The form is read through an
 * allow-list of keys: identity, education, experience and skills. Anything else posted
 * (an address, a user_id, a salary) is ignored, and the saved profile's owner section is always {}.
 */

export type ProfileState = { status: "saved" | "error"; message: string } | null;

export async function saveProfile(_prev: ProfileState, formData: FormData): Promise<ProfileState> {
  const { user, stores } = await hostedContext();
  const current = (await stores.profile.get(user.id)) ?? emptyProfile(user.email);
  const result = applyProfileForm(current, formData);
  if (!result.ok) return { status: "error", message: result.message };
  await stores.profile.save(user.id, result.profile);
  revalidatePath("/h/profile");
  revalidatePath("/h");
  return { status: "saved", message: "Saved." };
}
