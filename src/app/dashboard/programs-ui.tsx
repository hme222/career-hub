"use client";

import { useActionState } from "react";
import { datesText, PROGRAM_STAGES, STAGE_LABEL, type Program } from "@/lib/programs/types";
import { ConfirmStep } from "./confirm-step";
import { addProgramAction, removeProgramAction, updateProgramAction, type ProgramResult } from "./program-actions";

export type ProgramView = Program & {
  /** Email threads with this school: counts and the newest, computed on the server. */
  mail: { count: number; lastDate: string; status: string; yourMove: boolean; nudge: boolean } | null;
  /** Whole days until the deadline, negative when past; null with no deadline. */
  daysLeft: number | null;
};

function Fields({ p }: { p?: Program }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="grid gap-1 text-sm">School
        <input name="school" required maxLength={120} defaultValue={p?.school} className="field" placeholder="Pratt Institute" />
      </label>
      <label className="grid gap-1 text-sm">Program
        <input name="program" maxLength={160} defaultValue={p?.program} className="field" placeholder="MS Information Experience Design" />
      </label>
      <label className="grid gap-1 text-sm">Where you are with it
        <select name="stage" defaultValue={p?.stage ?? "researching"} className="field">
          {PROGRAM_STAGES.map((s) => <option key={s} value={s}>{STAGE_LABEL[s]}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-sm">Application deadline
        <input name="deadline" type="date" defaultValue={p?.deadline} className="field" />
      </label>
      <label className="grid gap-1 text-sm sm:col-span-2">Program page link
        <input name="url" type="url" maxLength={500} defaultValue={p?.url} className="field" placeholder="https://…" />
      </label>
      <label className="grid gap-1 text-sm sm:col-span-2">Other dates (one per line: date, then a label)
        <textarea name="dates" rows={3} maxLength={1200} defaultValue={p ? datesText(p.dates) : ""} className="field !rounded-2xl" placeholder={"2027-02-01 Financial aid deadline\n2027-03-15 Decision expected"} />
      </label>
      <label className="grid gap-1 text-sm sm:col-span-2">Your notes
        <textarea name="notes" rows={4} maxLength={4000} defaultValue={p?.notes} className="field !rounded-2xl" placeholder="Cost, what they asked for, who you spoke to, what to ask next" />
      </label>
    </div>
  );
}

function Message({ r }: { r: ProgramResult }) {
  return <span aria-live="polite" className={`text-sm ${r && !r.ok ? "text-red-700" : "text-[var(--muted)]"}`}>{r?.message ?? ""}</span>;
}

export function AddProgram() {
  const [r, action, pending] = useActionState<ProgramResult, FormData>(addProgramAction, null);
  return (
    <details className="rounded-2xl bg-[var(--glass)] p-4" open={false}>
      <summary className="cursor-pointer font-medium">+ Add a program</summary>
      <form action={action} className="mt-4 grid gap-4" key={r?.ok ? "done" : "form"}>
        <Fields />
        <div className="flex items-center gap-3">
          <button className="btn btn-primary !px-5 !py-2 text-sm" disabled={pending}>{pending ? "Adding…" : "Add program"}</button>
          <Message r={r} />
        </div>
      </form>
    </details>
  );
}

function Row({ p }: { p: ProgramView }) {
  const [r, action, pending] = useActionState<ProgramResult, FormData>(updateProgramAction, null);
  const due = p.daysLeft === null ? null : p.daysLeft < 0 ? `deadline passed ${-p.daysLeft} days ago` : p.daysLeft === 0 ? "deadline today" : `${p.daysLeft} days to the deadline`;
  return (
    <li className="py-4">
      <details>
        <summary className="flex cursor-pointer flex-wrap items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="font-medium">{p.school}</span>
            {p.program ? <span>: {p.program}</span> : null}
            <br />
            <span className="text-xs text-[var(--muted)]">
              {due ?? "No deadline set"}
              {p.deadline ? ` (${p.deadline})` : ""}
              {p.mail ? ` · ${p.mail.count} email${p.mail.count === 1 ? "" : "s"}, last ${p.mail.lastDate.slice(0, 10)}` : " · no emails found yet"}
              {p.mail?.yourMove ? " · they are waiting on you" : p.mail?.nudge ? " · time for a polite nudge" : ""}
            </span>
          </span>
          <span className="flex items-center gap-2">
            {p.notes ? <span className="badge badge-neutral">has notes</span> : null}
            <span className={`badge ${p.stage === "admitted" ? "badge-mint" : p.stage === "not-admitted" || p.stage === "declined" ? "badge-pink" : p.stage === "applied" || p.stage === "interview" ? "badge-lilac" : "badge-neutral"}`}>{STAGE_LABEL[p.stage]}</span>
          </span>
        </summary>
        <form action={action} className="mt-4 grid gap-4">
          <input type="hidden" name="id" value={p.id} />
          <Fields p={p} />
          <div className="flex flex-wrap items-center gap-3">
            <button className="btn btn-primary !px-5 !py-2 text-sm" disabled={pending}>{pending ? "Saving…" : "Save changes"}</button>
            {p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="btn btn-ghost !px-4 !py-2 text-sm">Open the program page</a> : null}
            <Message r={r} />
          </div>
        </form>
        <div className="mt-3">
          <ConfirmStep
            label="Remove from my list"
            ariaLabel={`Remove ${p.school} from my list`}
            question={`Remove ${p.school}? Its deadline, dates and notes are deleted; the emails stay in Gmail.`}
            confirmLabel="Yes, remove"
            onConfirm={async () => {
              const fd = new FormData();
              fd.set("id", p.id);
              await removeProgramAction(fd);
            }}
          />
        </div>
      </details>
    </li>
  );
}

export function ProgramList({ programs }: { programs: ProgramView[] }) {
  return (
    <div className="grid gap-5">
      {programs.length ? (
        <ul className="divide-y divide-[var(--glass-border)]">{programs.map((p) => <Row key={p.id} p={p} />)}</ul>
      ) : (
        <p className="text-[var(--muted)]">No programs yet. Add one to keep your deadline, stage and notes next to its emails.</p>
      )}
      <AddProgram />
    </div>
  );
}
