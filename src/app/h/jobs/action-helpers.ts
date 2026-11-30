import { revalidatePath } from "next/cache";
import { AI_OFF_MESSAGE } from "@/lib/hosted/chat-copy";
import { capConfig, withAiBudget, type BudgetResult, type CapDeps } from "@/lib/hosted/cap";
import { field } from "@/lib/hosted/form";
import type { ApprovableText, Stores, UserId } from "@/lib/stores/types";
import { hostedContext } from "../deps";

/**
 * Shared pieces of the job Server Actions (notes, follow-up drafts, cover letters). Not a "use server" file
 * itself: the action files import these and export their own async functions. Messages name the field,
 * never the value.
 */

/** Form state for an approvable text (follow-up draft or cover letter). */
export type ApprovalFormState = { status?: "saved" | "approved"; message?: string } | null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The job id from the form's `id` field: a positive whole number of at most 15 digits. */
export function parseJobId(fd: FormData): number {
  const raw = field(fd, "id");
  if (raw === undefined || !/^\d{1,15}$/.test(raw) || Number(raw) <= 0) throw new Error("Value for id is not valid.");
  return Number(raw);
}

/** A UUID from the named form field (a draft or letter id). */
export function parseUuidField(fd: FormData, name: string): string {
  const raw = field(fd, name);
  if (raw === undefined || !UUID.test(raw)) throw new Error(`Value for ${name} is not valid.`);
  return raw;
}

/** The plain AI-off message when either cap is 0 (the default), otherwise undefined. */
export function aiOffMessage(): string | undefined {
  const caps = capConfig();
  return caps.perUserCents <= 0 || caps.ceilingCents <= 0 ? AI_OFF_MESSAGE : undefined;
}

/**
 * What withAiBudget settles a model call at. Any response Anthropic returned is billed, refusals and unreadable
 * replies included: settle to its cost, or the full reservation if usage is unknown. Release in full (0) only when
 * no response arrived (thrown or connection error).
 */
export function settleCents(r: { ok: true; actualCents: number } | { ok: false; actualCents?: number; billed?: boolean }, estimate: number): number {
  return r.ok ? r.actualCents : (r.actualCents ?? (r.billed ? estimate : 0));
}

type ModelReply = { ok: true; actualCents: number } | { ok: false; actualCents?: number; billed?: boolean };

/**
 * One model call through the AI cap: reserve `estimate`, make the call, settle with settleCents. Nothing is sent
 * unless the reservation succeeds; the reply is returned as the model module gave it. The caller passes
 * `() => capDeps(usageClient(), user.id)` (a factory, so a missing service-role key fails closed to the refusal), so only the action files themselves import the usage client.
 */
export function budgetedCall<R extends ModelReply>(deps: CapDeps | (() => CapDeps), estimate: number, call: () => Promise<R>): Promise<BudgetResult<R>> {
  return withAiBudget(deps, estimate, async () => {
    const r = await call();
    return { result: r, actualCents: settleCents(r, estimate) };
  });
}

type ApprovalOps = {
  edit(u: UserId, id: string, body: string): Promise<ApprovableText>;
  approve(u: UserId, id: string): Promise<ApprovableText>;
};

/**
 * Edit and approve handlers for one approvable kind. They never call the model and never touch the cap. The user
 * comes from the session; the only ids read from the form are the job id and the text id (in `idField`), and
 * the store finds the text only among that user's own rows.
 */
export function approvalHandlers(opts: { store: (s: Stores) => ApprovalOps; idField: string; maxChars: number; noun: string }) {
  return {
    async edit(formData: FormData): Promise<ApprovalFormState> {
      const { user, stores } = await hostedContext();
      const pipelineId = parseJobId(formData);
      const id = parseUuidField(formData, opts.idField);
      const body = field(formData, "body", opts.maxChars) ?? "";
      try {
        await opts.store(stores).edit(user.id, id, body);
      } catch (e) {
        // Store messages name the problem, never the text.
        return { message: e instanceof Error ? e.message : `The ${opts.noun} could not be saved.` };
      }
      revalidatePath(`/h/jobs/${pipelineId}`);
      return { status: "saved" };
    },
    async approve(formData: FormData): Promise<ApprovalFormState> {
      const { user, stores } = await hostedContext();
      const pipelineId = parseJobId(formData);
      const id = parseUuidField(formData, opts.idField);
      try {
        await opts.store(stores).approve(user.id, id);
      } catch (e) {
        return { message: e instanceof Error ? e.message : `The ${opts.noun} could not be approved.` };
      }
      revalidatePath(`/h/jobs/${pipelineId}`);
      return { status: "approved" };
    },
  };
}
