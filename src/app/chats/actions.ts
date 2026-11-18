"use server";

import { revalidatePath } from "next/cache";
import { deleteChat } from "@/lib/chats/store";
import { isOwnerSignedIn } from "@/lib/dashboard/session";

export async function removeChatForm(fd: FormData): Promise<void> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
  await deleteChat(String(fd.get("id") ?? ""));
  revalidatePath("/chats");
}
