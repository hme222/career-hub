import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { memoryStores } from "@/lib/stores/memory";
import type { Stores } from "@/lib/stores/types";

const h = vi.hoisted(() => ({
  stores: null as unknown as Stores,
  user: null as { id: string; email: string } | null,
  rpc: vi.fn(),
  turn: vi.fn(),
  usageClientCalls: 0,
}));
vi.mock("@/lib/hosted/auth", () => ({
  requireUser: async () => {
    if (!h.user) throw new Error("REDIRECT /sign-in");
    return h.user;
  },
  supabaseServer: async () => ({}),
}));
vi.mock("@/lib/stores/supabase", () => ({ supabaseStores: () => h.stores }));
vi.mock("@/lib/hosted/usage-client", () => ({
  usageClient: () => {
    h.usageClientCalls++;
    return { rpc: h.rpc };
  },
}));
vi.mock("@/lib/ai/mock-interview", async () => {
  const real = await vi.importActual<typeof import("@/lib/ai/mock-interview")>("@/lib/ai/mock-interview");
  return { ...real, nextInterviewTurn: h.turn };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import { AI_OFF_MESSAGE } from "@/lib/hosted/chat-copy";
import { CAP_REFUSAL } from "@/lib/hosted/cap";
import { INTERVIEW_CHANGED, MAX_ANSWER_CHARS, MAX_QUESTIONS, type InterviewTurn } from "@/lib/stores/types";
import { answerInterview, startInterview } from "./interview-actions";

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

let jobCount = 0;
async function ownJob(userId = "user-1", description = "Design tools for nurses."): Promise<number> {
  const n = jobCount++;
  const rec = await h.stores.pipeline.add(userId, { title: "UX", company: n === 0 ? "Acme" : `Acme ${n}`, employerDomain: "", postingUrl: "https://acme.test/jobs/1", source: "manual", stage: "saved", description, notes: "private-note", contactName: "Sam Rivera" });
  return rec.id;
}
async function saveProfile(userId = "user-1") {
  await h.stores.profile.save(userId, {
    identity: { firstName: "Ada", lastName: "Lovelace-secret", email: "ada@example.test", phone: "555-0100", city: "Queens-secret", linkedinUrl: "", portfolioUrl: "", headline: "Product designer" },
    education: [{ school: "Secret U", degree: "BA" }],
    experience: [{ employer: "Clinic Co", title: "UX Designer", start: "2021", end: "2024", location: "Secret City" }],
    skills: ["Figma"],
    owner: {},
  });
}
const q = (text = "Why this role?"): InterviewTurn => ({ role: "interviewer", text });
const a = (text = "I like the users."): InterviewTurn => ({ role: "candidate", text });
const asks = (text: string) => ({ ok: true, text, done: false, actualCents: 1.2 });

/** An interview on the user's own job that has `answered` answered questions and one open question. */
async function openInterview(userId = "user-1", answered = 0) {
  const jobId = await ownJob(userId);
  const i = await h.stores.interviews.start(userId, jobId);
  const turns: InterviewTurn[] = [...Array.from({ length: answered }, (_, n) => [q(`Q${n + 1}`), a(`A${n + 1}`)]).flat(), q(`Q${answered + 1}`)];
  await h.stores.interviews.append(userId, i.id, 0, turns);
  return { jobId, interviewId: i.id };
}

beforeEach(() => {
  h.stores = memoryStores();
  jobCount = 0;
  h.user = { id: "user-1", email: "friend@example.test" };
  h.rpc.mockReset();
  h.turn.mockReset();
  h.usageClientCalls = 0;
});
afterEach(() => vi.unstubAllEnvs());

describe("interviews with the cap at 0 (the default)", () => {
  it("start refuses with the AI-off message, calls nothing and creates nothing", async () => {
    const id = await ownJob();
    const r = await startInterview(null, form({ id: String(id) }));
    expect(r?.message).toBe(AI_OFF_MESSAGE);
    expect(h.turn).not.toHaveBeenCalled();
    expect(h.usageClientCalls).toBe(0);
    expect(await h.stores.interviews.list("user-1", id)).toEqual([]);
  });

  it("answer refuses mid-interview, keeps the transcript untouched, and the interview can be resumed", async () => {
    const { jobId, interviewId } = await openInterview("user-1", 2);
    const before = (await h.stores.interviews.get("user-1", interviewId))!.transcript;
    const r = await answerInterview(null, form({ id: String(jobId), interviewId, answer: "My answer." }));
    expect(r?.message).toContain(AI_OFF_MESSAGE);
    expect(r?.message).toMatch(/not saved/i);
    expect(h.turn).not.toHaveBeenCalled();
    expect((await h.stores.interviews.get("user-1", interviewId))!.transcript).toEqual(before);
  });
});

describe("interviews with a budget", () => {
  beforeEach(async () => {
    vi.stubEnv("AI_CAP_PER_USER_CENTS", "500");
    vi.stubEnv("AI_CEILING_CENTS", "5000");
    h.rpc.mockResolvedValue({ data: true, error: null });
    await saveProfile();
  });

  it("requires a signed-in user first", async () => {
    h.user = null;
    await expect(startInterview(null, form({ id: "1" }))).rejects.toThrow(/REDIRECT \/sign-in/);
    await expect(answerInterview(null, form({ id: "1", interviewId: "11111111-1111-4111-8111-111111111111", answer: "x" }))).rejects.toThrow(/REDIRECT \/sign-in/);
    expect(h.usageClientCalls).toBe(0);
  });

  it("start refuses a job with blank posting text before reserving anything", async () => {
    const id = await ownJob("user-1", "  ");
    const r = await startInterview(null, form({ id: String(id) }));
    expect(r?.message).toBe("Add the posting text to this job first.");
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.turn).not.toHaveBeenCalled();
    expect(await h.stores.interviews.list("user-1", id)).toEqual([]);
  });

  it("start works without a profile", async () => {
    h.stores = memoryStores();
    const id = await ownJob();
    h.turn.mockResolvedValue(asks("Why Acme?"));
    const r = await startInterview(null, form({ id: String(id) }));
    expect(r?.status).toBe("saved");
    expect(h.turn.mock.calls[0][0].profile).toEqual({ firstName: "", skills: [], experience: [] });
  });

  it("start reserves once for the session user, asks one question and saves it, from only the listed fields", async () => {
    const id = await ownJob();
    h.turn.mockResolvedValue(asks("Why Acme?"));
    const r = await startInterview(null, form({ id: String(id), user_id: "user-2" }));
    expect(r?.status).toBe("saved");
    expect(h.turn).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledTimes(2);
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ p_user_id: "user-1" });
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ p_user_id: "user-1", actual: 2 });
    const arg = h.turn.mock.calls[0][0];
    // start reaches the model module only to order roles newest first; mock-interview.test.ts checks it is never sent.
    expect(arg).toEqual({
      job: { title: "UX", company: "Acme", description: "Design tools for nurses." },
      profile: { firstName: "Ada", headline: "Product designer", skills: ["Figma"], experience: [{ employer: "Clinic Co", title: "UX Designer", start: "2021" }] },
      transcript: [],
    });
    for (const secret of ["ada@example.test", "555-0100", "Lovelace-secret", "Queens-secret", "Secret U", "Secret City", "private-note", "Sam Rivera"]) {
      expect(JSON.stringify(arg)).not.toContain(secret);
    }
    const [i] = await h.stores.interviews.list("user-1", id);
    expect(i).toMatchObject({ pipelineId: id, transcript: [q("Why Acme?")], done: false });
  });

  it("start refuses while an open interview exists for the job, and asks nothing", async () => {
    const { jobId } = await openInterview();
    const r = await startInterview(null, form({ id: String(jobId) }));
    expect(r?.message).toMatch(/open interview/i);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("start with the reservation refused creates nothing", async () => {
    const id = await ownJob();
    h.rpc.mockResolvedValue({ data: false, error: null });
    const r = await startInterview(null, form({ id: String(id) }));
    expect(r?.message).toContain(CAP_REFUSAL);
    expect(h.turn).not.toHaveBeenCalled();
    expect(await h.stores.interviews.list("user-1", id)).toEqual([]);
  });

  it("user B cannot start an interview on user A's job", async () => {
    const id = await ownJob("user-1");
    h.user = { id: "user-2", email: "other@example.test" };
    await expect(startInterview(null, form({ id: String(id) }))).rejects.toThrow(/REDIRECT \/h\/jobs$/);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("an answer is saved together with the next question, one reservation per turn", async () => {
    const { jobId, interviewId } = await openInterview();
    h.turn.mockResolvedValue(asks("Tell me about a hard project."));
    const r = await answerInterview(null, form({ id: String(jobId), interviewId, answer: "  I like the users.  " }));
    expect(r?.status).toBe("saved");
    expect(h.turn).toHaveBeenCalledTimes(1);
    expect(h.rpc).toHaveBeenCalledTimes(2);
    expect(h.turn.mock.calls[0][0].transcript).toEqual([q("Q1"), a("I like the users.")]);
    expect((await h.stores.interviews.get("user-1", interviewId))!.transcript).toEqual([q("Q1"), a("I like the users."), q("Tell me about a hard project.")]);
  });

  it("an answer over MAX_ANSWER_CHARS is truncated, never refused or echoed", async () => {
    const { jobId, interviewId } = await openInterview();
    h.turn.mockResolvedValue(asks("Next?"));
    const r = await answerInterview(null, form({ id: String(jobId), interviewId, answer: "secret".repeat(MAX_ANSWER_CHARS) }));
    expect(r?.status).toBe("saved");
    const saved = (await h.stores.interviews.get("user-1", interviewId))!.transcript[1];
    expect(saved.text).toHaveLength(MAX_ANSWER_CHARS);
    expect(h.turn.mock.calls[0][0].transcript[1].text).toHaveLength(MAX_ANSWER_CHARS);
  });

  it("an empty answer is refused before reserving", async () => {
    const { jobId, interviewId } = await openInterview();
    const r = await answerInterview(null, form({ id: String(jobId), interviewId, answer: "   " }));
    expect(r?.message).toBe("Write your answer first.");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("after MAX_QUESTIONS answered questions the interview finishes with feedback", async () => {
    const { jobId, interviewId } = await openInterview("user-1", MAX_QUESTIONS - 1);
    h.turn.mockResolvedValue({ ok: true, text: "You named a real result in answer 2.", done: true, feedback: "You named a real result in answer 2.", actualCents: 3 });
    const r = await answerInterview(null, form({ id: String(jobId), interviewId, answer: "Last answer." }));
    expect(r?.status).toBe("finished");
    const i = (await h.stores.interviews.get("user-1", interviewId))!;
    expect(i.done).toBe(true);
    expect(i.feedback).toBe("You named a real result in answer 2.");
    expect(i.transcript.at(-1)).toEqual(a("Last answer."));
    expect(i.transcript.filter((t) => t.role === "interviewer")).toHaveLength(MAX_QUESTIONS);
  });

  it("a finished interview refuses further answers with a plain message and asks nothing", async () => {
    const { jobId, interviewId } = await openInterview();
    await h.stores.interviews.finish("user-1", interviewId, 1, [a()], "Done.");
    const r = await answerInterview(null, form({ id: String(jobId), interviewId, answer: "More." }));
    expect(r?.message).toMatch(/finished/i);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.turn).not.toHaveBeenCalled();
  });

  it("a cap refusal mid-interview keeps the transcript so far, saves no answer, and the interview resumes later", async () => {
    const { jobId, interviewId } = await openInterview("user-1", 2);
    const before = (await h.stores.interviews.get("user-1", interviewId))!.transcript;
    h.rpc.mockResolvedValueOnce({ data: false, error: null });
    const refused = await answerInterview(null, form({ id: String(jobId), interviewId, answer: "My third answer." }));
    expect(refused?.message).toContain(CAP_REFUSAL);
    expect(refused?.message).toMatch(/not saved/i);
    expect(refused?.message).not.toContain("My third answer.");
    expect(h.turn).not.toHaveBeenCalled();
    expect((await h.stores.interviews.get("user-1", interviewId))!.transcript).toEqual(before);
    // Later, with budget again: the same answer goes through and the interview continues.
    h.turn.mockResolvedValue(asks("Q4"));
    const later = await answerInterview(null, form({ id: String(jobId), interviewId, answer: "My third answer." }));
    expect(later?.status).toBe("saved");
    expect((await h.stores.interviews.get("user-1", interviewId))!.transcript).toEqual([...before, a("My third answer."), q("Q4")]);
  });

  it("a billed but unusable reply saves nothing and settles at its cost", async () => {
    const { jobId, interviewId } = await openInterview();
    h.turn.mockResolvedValue({ ok: false, message: "Claude's reply could not be read.", actualCents: 2.4, billed: true });
    const r = await answerInterview(null, form({ id: String(jobId), interviewId, answer: "An answer." }));
    expect(r?.message).toMatch(/could not be read/);
    expect(r?.message).toMatch(/not saved/i);
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 3 });
    expect((await h.stores.interviews.get("user-1", interviewId))!.transcript).toEqual([q("Q1")]);
  });

  it("settles 0 when no response arrived", async () => {
    const { jobId, interviewId } = await openInterview();
    h.turn.mockResolvedValue({ ok: false, message: "Could not reach Anthropic. Try again shortly." });
    await answerInterview(null, form({ id: String(jobId), interviewId, answer: "An answer." }));
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 0 });
  });

  it("a lost race with another tab returns the plain message, bills once, and loses neither tab's turn", async () => {
    const { jobId, interviewId } = await openInterview();
    // While this request waits on the model, another tab saves its own answer and question.
    h.turn.mockImplementation(async () => {
      await h.stores.interviews.append("user-1", interviewId, 1, [a("other tab"), q("Q2 from other tab")]);
      return asks("Q2 from this tab");
    });
    const r = await answerInterview(null, form({ id: String(jobId), interviewId, answer: "this tab" }));
    expect(r?.message).toBe(INTERVIEW_CHANGED);
    expect(h.rpc).toHaveBeenCalledTimes(2);
    expect((await h.stores.interviews.get("user-1", interviewId))!.transcript).toEqual([q("Q1"), a("other tab"), q("Q2 from other tab")]);
  });

  it("user B cannot read or append to user A's interview; A's transcript is untouched", async () => {
    const { jobId, interviewId } = await openInterview("user-1");
    h.user = { id: "user-2", email: "other@example.test" };
    const ownB = await ownJob("user-2");
    const viaOwnJob = await answerInterview(null, form({ id: String(ownB), interviewId, answer: "hijack" }));
    expect(viaOwnJob?.message).toMatch(/not found/i);
    const viaAJob = await answerInterview(null, form({ id: String(jobId), interviewId, answer: "hijack" }));
    expect(viaAJob?.message).toMatch(/not found/i);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.turn).not.toHaveBeenCalled();
    expect((await h.stores.interviews.get("user-1", interviewId))!.transcript).toEqual([q("Q1")]);
  });

  it("an interview id from another job of the same user is not found", async () => {
    const { interviewId } = await openInterview();
    const other = await ownJob();
    const r = await answerInterview(null, form({ id: String(other), interviewId, answer: "x" }));
    expect(r?.message).toMatch(/not found/i);
  });

  it("rejects a bad interview id without calling anything", async () => {
    await expect(answerInterview(null, form({ id: "1", interviewId: "nope", answer: "x" }))).rejects.toThrow(/interviewId/);
    expect(h.rpc).not.toHaveBeenCalled();
  });
});

describe("the app never sends", () => {
  it("the action and model modules import no email, messaging or fetch client", () => {
    for (const f of ["./interview-actions.ts", "../../../lib/ai/mock-interview.ts"]) {
      const src = readFileSync(new URL(f, import.meta.url), "utf8");
      expect(src).not.toMatch(/nodemailer|sendgrid|resend|twilio|smtp|gmail|\bfetch\(|axios/i);
    }
  });
});
