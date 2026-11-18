"use server";

import { revalidatePath } from "next/cache";
import { isOwnerSignedIn } from "@/lib/dashboard/session";
import { addProgram, parseDates, PROGRAM_STAGES, removeProgram, updateProgram, type ProgramStage } from "@/lib/programs/store";

/** Server Actions are reachable by direct POST, so every one checks the owner session. */

export type ProgramResult = { ok: boolean; message: string } | null;

function fields(fd: FormData) {
  const stage = String(fd.get("stage") ?? "researching") as ProgramStage;
  return {
    school: String(fd.get("school") ?? ""),
    program: String(fd.get("program") ?? ""),
    stage: PROGRAM_STAGES.includes(stage) ? stage : ("researching" as const),
    deadline: String(fd.get("deadline") ?? ""),
    url: String(fd.get("url") ?? ""),
    dates: parseDates(String(fd.get("dates") ?? "")),
    notes: String(fd.get("notes") ?? ""),
  };
}

async function guard(): Promise<void> {
  if (!(await isOwnerSignedIn())) throw new Error("Not authorized.");
}

export async function addProgramAction(_prev: ProgramResult, fd: FormData): Promise<ProgramResult> {
  await guard();
  try {
    await addProgram(fields(fd));
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not add it." };
  }
  revalidatePath("/dashboard");
  return { ok: true, message: "Added to your list." };
}

export async function updateProgramAction(_prev: ProgramResult, fd: FormData): Promise<ProgramResult> {
  await guard();
  try {
    await updateProgram(String(fd.get("id") ?? ""), fields(fd));
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : "Could not save." };
  }
  revalidatePath("/dashboard");
  return { ok: true, message: "Saved." };
}

export async function removeProgramAction(fd: FormData): Promise<void> {
  await guard();
  await removeProgram(String(fd.get("id") ?? ""));
  revalidatePath("/dashboard");
}
