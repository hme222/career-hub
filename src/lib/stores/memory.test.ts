import { describe, expect, it } from "vitest";
import { memoryStores } from "./memory";
import { INTERVIEW_CHANGED, INTERVIEW_FINISHED, MAX_ANSWER_CHARS, MAX_COVER_LETTER_CHARS, MAX_FEEDBACK_CHARS, MAX_TRANSCRIPT_TURNS, MAX_VOICE_CHARS, type InterviewTurn } from "./types";

const job = { title: "UX Designer", company: "Acme", employerDomain: "acme.com", postingUrl: "https://acme.com/j/1", source: "manual" as const, stage: "saved" as const };

describe("memory pipeline", () => {
  it("never lists one user's records for another", async () => {
    const { pipeline } = memoryStores();
    await pipeline.add("a", job);
    expect(await pipeline.list("b")).toEqual([]);
    expect(await pipeline.list("a")).toHaveLength(1);
  });
  it("returns the same record for the same posting per user, separate records across users", async () => {
    const { pipeline } = memoryStores();
    const first = await pipeline.add("a", job);
    const again = await pipeline.add("a", { ...job, company: "ACME ", title: "ux designer" });
    expect(again.id).toBe(first.id);
    expect(await pipeline.list("a")).toHaveLength(1);
    const other = await pipeline.add("b", job);
    expect(await pipeline.list("b")).toHaveLength(1);
    expect(other.jobKey).toBe(first.jobKey);
  });
  it("finds by key only within the user", async () => {
    const { pipeline } = memoryStores();
    await pipeline.add("a", job);
    const q = { company: "Acme", title: "UX Designer", url: job.postingUrl };
    expect(await pipeline.findByKey("a", q)).toBeDefined();
    expect(await pipeline.findByKey("b", q)).toBeUndefined();
  });
  it("sets no follow-up date when a job becomes applied, and reports a date the owner set as due", async () => {
    const { pipeline } = memoryStores();
    const r = await pipeline.add("a", job);
    const u = await pipeline.update("a", r.id, { stage: "applied", appliedOn: "2026-01-01" });
    expect(u.nextFollowUp).toBeUndefined();
    expect(await pipeline.dueFollowUps("a", "2026-02-01")).toEqual([]);
    await pipeline.update("a", r.id, { nextFollowUp: "2026-01-20" });
    expect(await pipeline.dueFollowUps("a", "2026-01-19")).toEqual([]);
    expect(await pipeline.dueFollowUps("a", "2026-01-20")).toHaveLength(1);
    expect(await pipeline.dueFollowUps("b", "2026-01-20")).toEqual([]);
  });
  it("filters by stage, rejects bad input, and refuses another user's id", async () => {
    const { pipeline } = memoryStores();
    const r = await pipeline.add("a", job);
    expect(await pipeline.list("a", { stage: "applied" })).toEqual([]);
    await expect(pipeline.update("a", r.id, { stage: "nope" as never })).rejects.toThrow(/stage/i);
    await expect(pipeline.update("b", r.id, { notes: "x" })).rejects.toThrow(/not found/i);
  });
  it("lists every row of the user with no filter, and gets one by id for that user only", async () => {
    const { pipeline } = memoryStores();
    const a1 = await pipeline.add("a", job);
    const a2 = await pipeline.add("a", { ...job, title: "Other", postingUrl: "https://acme.com/j/2", stage: "applied" });
    await pipeline.add("b", job);
    expect((await pipeline.list("a")).map((r) => r.id)).toEqual([a1.id, a2.id]);
    expect(await pipeline.get("a", a1.id)).toEqual(a1);
    expect(await pipeline.get("b", a1.id)).toBeUndefined();
    expect(await pipeline.get("a", 9999)).toBeUndefined();
  });
  it("returns the current row for an empty or unknown-keys-only patch, and get finds nothing for unusable ids", async () => {
    const { pipeline } = memoryStores();
    const r = await pipeline.add("a", job);
    expect(await pipeline.update("a", r.id, {})).toEqual(r);
    expect(await pipeline.update("a", r.id, { bogus: "x" } as never)).toEqual(r);
    expect(await pipeline.get("a", r.id)).toEqual(r);
    for (const id of [0, -1, 1.5, Number.NaN]) expect(await pipeline.get("a", id)).toBeUndefined();
  });
  it("reports open applications as stale after quiet days", async () => {
    const t = new Date("2026-01-01T00:00:00Z");
    const { pipeline } = memoryStores({ now: () => t });
    const r = await pipeline.add("a", job);
    await pipeline.update("a", r.id, { stage: "applied", appliedOn: "2026-01-01" });
    expect(await pipeline.stale("a", "2026-02-01")).toEqual([]);
    expect(await pipeline.stale("a", "2026-03-02")).toHaveLength(1);
    expect(await pipeline.stale("b", "2026-03-02")).toEqual([]);
  });
});

describe("memory profile", () => {
  it("keeps profiles per user", async () => {
    const { profile } = memoryStores();
    expect(await profile.get("a")).toBeNull();
    const p = { name: "A", owner: { salaryExpectation: "secret" } } as never;
    await profile.save("a", p);
    expect(await profile.get("a")).toEqual({ name: "A", owner: {} });
    expect(await profile.get("b")).toBeNull();
  });
});

describe("memory chats", () => {
  const turn = { question: "q", lines: ["l"], source: "local" as const };
  it("appends, lists, gets and removes per user", async () => {
    const { chats } = memoryStores();
    const id = await chats.append("a", null, turn);
    expect(await chats.append("a", id, turn)).toBe(id);
    expect((await chats.list("a"))[0]).toMatchObject({ id, count: 2, claude: false });
    expect(await chats.list("b")).toEqual([]);
    expect(await chats.get("b", id)).toBeNull();
    expect((await chats.get("a", id))?.turns).toHaveLength(2);
    await chats.remove("b", id);
    expect(await chats.get("a", id)).not.toBeNull();
    await chats.remove("a", id);
    expect(await chats.get("a", id)).toBeNull();
  });
});

describe("memory notes", () => {
  const n = { raw: "raw text", summary: "sum", nextFocus: "focus" };
  it("adds and lists newest first, per user and per job", async () => {
    const { pipeline, notes } = memoryStores();
    const j1 = await pipeline.add("a", job);
    const j2 = await pipeline.add("a", { ...job, title: "Other", postingUrl: "https://acme.com/j/2" });
    const first = await notes.add("a", j1.id, n);
    const second = await notes.add("a", j1.id, { ...n, raw: "later" });
    await notes.add("a", j2.id, n);
    expect(first).toMatchObject({ pipelineId: j1.id, ...n });
    expect((await notes.list("a", j1.id)).map((x) => x.id)).toEqual([second.id, first.id]);
    expect(await notes.list("a", j2.id)).toHaveLength(1);
    expect(await notes.list("b", j1.id)).toEqual([]);
  });
  it("listAll returns every note of the user across jobs, oldest first, and none of another user's", async () => {
    const { pipeline, notes } = memoryStores();
    const j1 = await pipeline.add("a", job);
    const j2 = await pipeline.add("a", { ...job, title: "Other", postingUrl: "https://acme.com/j/2" });
    const jb = await pipeline.add("b", job);
    const x = await notes.add("a", j1.id, n);
    const y = await notes.add("a", j2.id, { ...n, raw: "second job" });
    const z = await notes.add("a", j1.id, { ...n, raw: "third" });
    await notes.add("b", jb.id, { ...n, raw: "b only" });
    expect((await notes.listAll("a")).map((q) => q.id)).toEqual([x.id, y.id, z.id]);
    expect((await notes.listAll("b")).map((q) => q.raw)).toEqual(["b only"]);
    expect(await notes.listAll("nobody")).toEqual([]);
  });
  it("refuses a job that is not the user's, and over-long fields naming the field only", async () => {
    const { pipeline, notes } = memoryStores();
    const j = await pipeline.add("a", job);
    await expect(notes.add("b", j.id, n)).rejects.toThrow(/not found/i);
    await expect(notes.add("a", 9999, n)).rejects.toThrow(/not found/i);
    const err = await notes.add("a", j.id, { ...n, raw: "secret".repeat(2000) }).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/raw/);
    expect((err as Error).message).not.toContain("secret");
  });
});

describe("memory drafts", () => {
  async function setup() {
    const s = memoryStores();
    const j = await s.pipeline.add("a", job);
    return { ...s, j };
  }
  it("create gives status draft, per user and per job, newest first", async () => {
    const { drafts, pipeline, j } = await setup();
    const j2 = await pipeline.add("a", { ...job, title: "Other", postingUrl: "https://acme.com/j/2" });
    const first = await drafts.create("a", j.id, "one");
    const second = await drafts.create("a", j.id, "two");
    await drafts.create("a", j2.id, "elsewhere");
    expect(first).toMatchObject({ pipelineId: j.id, body: "one", status: "draft" });
    expect(first.approvedAt).toBeUndefined();
    expect((await drafts.list("a", j.id)).map((d) => d.id)).toEqual([second.id, first.id]);
    expect(await drafts.list("b", j.id)).toEqual([]);
    expect(await drafts.listAll("a")).toHaveLength(3);
    expect(await drafts.listAll("b")).toEqual([]);
  });
  it("draft to approved only with a non-empty body; approving twice keeps the first stamp", async () => {
    const { drafts, j } = await setup();
    const d = await drafts.create("a", j.id, "text");
    const ok = await drafts.approve("a", d.id);
    expect(ok.status).toBe("approved");
    expect(ok.approvedAt).toBeTruthy();
    expect((await drafts.approve("a", d.id)).approvedAt).toBe(ok.approvedAt);
    const e = await drafts.create("a", j.id, "x");
    await drafts.edit("a", e.id, " \n ");
    await expect(drafts.approve("a", e.id)).rejects.toThrow(/body/);
    expect((await drafts.list("a", j.id)).find((x) => x.id === e.id)?.status).toBe("draft");
  });
  it("editing an approved draft sends it back to draft and clears approvedAt", async () => {
    const { drafts, j } = await setup();
    const d = await drafts.create("a", j.id, "text");
    await drafts.approve("a", d.id);
    const back = await drafts.edit("a", d.id, "new text");
    expect(back).toMatchObject({ body: "new text", status: "draft" });
    expect(back.approvedAt).toBeUndefined();
  });
  it("refuses another user's job and draft, and over-long bodies naming the field only", async () => {
    const { drafts, j } = await setup();
    await expect(drafts.create("b", j.id, "x")).rejects.toThrow(/not found/i);
    await expect(drafts.create("a", 9999, "x")).rejects.toThrow(/not found/i);
    const d = await drafts.create("a", j.id, "mine");
    await expect(drafts.edit("b", d.id, "hijack")).rejects.toThrow(/not found/i);
    await expect(drafts.approve("b", d.id)).rejects.toThrow(/not found/i);
    expect((await drafts.list("a", j.id))[0]).toMatchObject({ body: "mine", status: "draft" });
    const err = await drafts.create("a", j.id, "secret".repeat(1000)).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/body/);
    expect((err as Error).message).not.toContain("secret");
    await expect(drafts.edit("a", d.id, "x".repeat(4001))).rejects.toThrow(/body/);
  });
});

describe("memory cover letters", () => {
  async function setup() {
    const s = memoryStores();
    const j = await s.pipeline.add("a", job);
    return { ...s, j };
  }
  it("a new letter is draft, per user and per job, newest first; listAll is the user's own only", async () => {
    const { coverLetters, pipeline, j } = await setup();
    const j2 = await pipeline.add("a", { ...job, title: "Other", postingUrl: "https://acme.com/j/2" });
    const first = await coverLetters.create("a", j.id, "one");
    const second = await coverLetters.create("a", j.id, "two");
    await coverLetters.create("a", j2.id, "elsewhere");
    expect(first).toMatchObject({ pipelineId: j.id, body: "one", status: "draft" });
    expect(first.approvedAt).toBeUndefined();
    expect((await coverLetters.list("a", j.id)).map((d) => d.id)).toEqual([second.id, first.id]);
    expect(await coverLetters.list("b", j.id)).toEqual([]);
    expect(await coverLetters.listAll("a")).toHaveLength(3);
    expect(await coverLetters.listAll("b")).toEqual([]);
  });
  it("approve fails on an empty body; approving twice keeps the first stamp", async () => {
    const { coverLetters, j } = await setup();
    const d = await coverLetters.create("a", j.id, "text");
    const ok = await coverLetters.approve("a", d.id);
    expect(ok.status).toBe("approved");
    expect((await coverLetters.approve("a", d.id)).approvedAt).toBe(ok.approvedAt);
    const e = await coverLetters.create("a", j.id, "x");
    await coverLetters.edit("a", e.id, "   ");
    await expect(coverLetters.approve("a", e.id)).rejects.toThrow(/body/);
    expect((await coverLetters.list("a", j.id)).find((x) => x.id === e.id)?.status).toBe("draft");
  });
  it("editing an approved letter returns it to draft and clears approvedAt", async () => {
    const { coverLetters, j } = await setup();
    const d = await coverLetters.create("a", j.id, "text");
    await coverLetters.approve("a", d.id);
    const back = await coverLetters.edit("a", d.id, "new text");
    expect(back).toMatchObject({ body: "new text", status: "draft" });
    expect(back.approvedAt).toBeUndefined();
  });
  it("user B cannot read, edit or approve user A's letter, or add one on A's job; over-long bodies name the field only", async () => {
    const { coverLetters, drafts, j } = await setup();
    await expect(coverLetters.create("b", j.id, "x")).rejects.toThrow(/not found/i);
    const d = await coverLetters.create("a", j.id, "mine");
    expect(await coverLetters.list("b", j.id)).toEqual([]);
    await expect(coverLetters.edit("b", d.id, "hijack")).rejects.toThrow(/Cover letter not found/);
    await expect(coverLetters.approve("b", d.id)).rejects.toThrow(/Cover letter not found/);
    expect((await coverLetters.list("a", j.id))[0]).toMatchObject({ body: "mine", status: "draft" });
    const err = await coverLetters.create("a", j.id, "secret".repeat(MAX_COVER_LETTER_CHARS)).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/body/);
    expect((err as Error).message).not.toContain("secret");
    await expect(coverLetters.edit("a", d.id, "x".repeat(MAX_COVER_LETTER_CHARS + 1))).rejects.toThrow(/body/);
    await expect(coverLetters.edit("a", d.id, "x".repeat(MAX_COVER_LETTER_CHARS))).resolves.toMatchObject({ status: "draft" });
    // Letters and follow-up drafts are separate lists.
    expect(await drafts.list("a", j.id)).toEqual([]);
  });
});

describe("memory voice", () => {
  it("saves, replaces and removes a sample per user; B cannot read A's", async () => {
    const { voice } = memoryStores();
    expect(await voice.get("a")).toBeNull();
    await voice.save("a", "first");
    await voice.save("a", "second");
    expect(await voice.get("a")).toBe("second");
    expect(await voice.get("b")).toBeNull();
    expect(await voice.getForExport("b")).toBeNull();
    await voice.remove("b");
    expect(await voice.get("a")).toBe("second");
    await voice.remove("a");
    expect(await voice.get("a")).toBeNull();
  });

  it("refuses over MAX_VOICE_CHARS and empty, naming the field and never the text", async () => {
    const { voice } = memoryStores();
    const err = await voice.save("a", "secret".repeat(MAX_VOICE_CHARS)).catch((e: Error) => e);
    expect((err as Error).message).toMatch(/sample/);
    expect((err as Error).message).not.toContain("secret");
    await expect(voice.save("a", "x".repeat(MAX_VOICE_CHARS))).resolves.toBeUndefined();
    await expect(voice.save("a", "  ")).rejects.toThrow(/sample/);
  });

  it("exports the sample with its saved time", async () => {
    const { voice } = memoryStores({ now: () => new Date("2026-11-24T10:00:00Z") });
    await voice.save("a", "mine");
    expect(await voice.getForExport("a")).toEqual({ sample: "mine", updatedAt: "2026-11-24T10:00:00.000Z" });
  });
});

describe("memory interviews", () => {
  const q: InterviewTurn = { role: "interviewer", text: "Why this role?" };
  const a: InterviewTurn = { role: "candidate", text: "I like the users." };
  async function setup() {
    const s = memoryStores();
    const j = await s.pipeline.add("a", job);
    return { ...s, j };
  }

  it("start gives an empty, open interview on the user's own job; list is per user and per job, newest first", async () => {
    const { interviews, pipeline, j } = await setup();
    const j2 = await pipeline.add("a", { ...job, title: "Other", postingUrl: "https://acme.com/j/2" });
    const first = await interviews.start("a", j.id);
    expect(first).toMatchObject({ pipelineId: j.id, transcript: [], done: false });
    expect(first.feedback).toBeUndefined();
    const second = await interviews.start("a", j.id);
    await interviews.start("a", j2.id);
    expect((await interviews.list("a", j.id)).map((i) => i.id)).toEqual([second.id, first.id]);
    expect(await interviews.list("b", j.id)).toEqual([]);
    expect(await interviews.listAll("a")).toHaveLength(3);
    expect(await interviews.listAll("b")).toEqual([]);
  });

  it("append adds turns when the transcript still has the expected length", async () => {
    const { interviews, j } = await setup();
    const i = await interviews.start("a", j.id);
    const one = await interviews.append("a", i.id, 0, [q]);
    expect(one.transcript).toEqual([q]);
    const two = await interviews.append("a", i.id, 1, [a, q]);
    expect(two.transcript).toEqual([q, a, q]);
    expect(await interviews.get("a", i.id)).toEqual(two);
  });

  it("a stale expected length is refused and loses nothing: the race guard", async () => {
    const { interviews, j } = await setup();
    const i = await interviews.start("a", j.id);
    await interviews.append("a", i.id, 0, [q]);
    // Two tabs both read length 1; the first save wins, the second is refused instead of overwriting.
    await interviews.append("a", i.id, 1, [{ role: "candidate", text: "tab one" }, q]);
    await expect(interviews.append("a", i.id, 1, [{ role: "candidate", text: "tab two" }, q])).rejects.toThrow(INTERVIEW_CHANGED);
    expect((await interviews.get("a", i.id))!.transcript.map((t) => t.text)).toEqual([q.text, "tab one", q.text]);
    await expect(interviews.finish("a", i.id, 1, [a], "Feedback")).rejects.toThrow(INTERVIEW_CHANGED);
  });

  it("finish records the last turns and feedback; a finished interview refuses further appends", async () => {
    const { interviews, j } = await setup();
    const i = await interviews.start("a", j.id);
    await interviews.append("a", i.id, 0, [q]);
    const done = await interviews.finish("a", i.id, 1, [a], "Your answer named a real result.");
    expect(done).toMatchObject({ done: true, feedback: "Your answer named a real result.", transcript: [q, a] });
    await expect(interviews.append("a", i.id, 2, [q])).rejects.toThrow(INTERVIEW_FINISHED);
    await expect(interviews.finish("a", i.id, 2, [], "again")).rejects.toThrow(INTERVIEW_FINISHED);
  });

  it("user B cannot read, append to or finish user A's interview, or start one on A's job", async () => {
    const { interviews, j } = await setup();
    await expect(interviews.start("b", j.id)).rejects.toThrow(/not found/i);
    const i = await interviews.start("a", j.id);
    expect(await interviews.get("b", i.id)).toBeNull();
    await expect(interviews.append("b", i.id, 0, [q])).rejects.toThrow(/Interview not found/);
    await expect(interviews.finish("b", i.id, 0, [], "x")).rejects.toThrow(/Interview not found/);
    expect((await interviews.get("a", i.id))!.transcript).toEqual([]);
  });

  it("refuses over-long or empty turns, bad roles, over-long feedback and too many turns, naming the field only", async () => {
    const { interviews, j } = await setup();
    const i = await interviews.start("a", j.id);
    const long = await interviews.append("a", i.id, 0, [{ role: "candidate", text: "secret".repeat(MAX_ANSWER_CHARS) }]).catch((e: Error) => e);
    expect((long as Error).message).toMatch(/text/);
    expect((long as Error).message).not.toContain("secret");
    await expect(interviews.append("a", i.id, 0, [{ role: "candidate", text: "  " }])).rejects.toThrow(/text/);
    await expect(interviews.append("a", i.id, 0, [{ role: "boss" as never, text: "x" }])).rejects.toThrow(/role/);
    await expect(interviews.finish("a", i.id, 0, [], "f".repeat(MAX_FEEDBACK_CHARS + 1))).rejects.toThrow(/feedback/);
    await expect(interviews.finish("a", i.id, 0, [], "  ")).rejects.toThrow(/feedback/);
    const many = Array.from({ length: MAX_TRANSCRIPT_TURNS + 1 }, () => q);
    await expect(interviews.append("a", i.id, 0, many)).rejects.toThrow(/transcript/);
    expect((await interviews.get("a", i.id))!.transcript).toEqual([]);
  });
});

describe("memory voice learning setting", () => {
  it("is off by default, persists on and off per user, and leaves the sample alone", async () => {
    const { voice } = memoryStores({ now: () => new Date("2026-11-30T10:00:00Z") });
    expect(await voice.getLearn("a")).toBe(false);
    expect(await voice.getSettingsForExport("a")).toBeNull();
    await voice.save("a", "mine");
    await voice.setLearn("a", true);
    expect(await voice.getLearn("a")).toBe(true);
    expect(await voice.getLearn("b")).toBe(false);
    expect(await voice.getSettingsForExport("a")).toEqual({ learnFromApproved: true, updatedAt: "2026-11-30T10:00:00.000Z" });
    await voice.setLearn("a", false);
    expect(await voice.getLearn("a")).toBe(false);
    expect(await voice.get("a")).toBe("mine");
    // Removing the sample does not touch the setting.
    await voice.setLearn("a", true);
    await voice.remove("a");
    expect(await voice.getLearn("a")).toBe(true);
  });
});
