import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { memoryStores } from "@/lib/stores/memory";
import type { Stores } from "@/lib/stores/types";
import type { PipelineStage } from "@/lib/jobs/types";

const h = vi.hoisted(() => ({
  stores: null as unknown as Stores,
  storeCalls: [] as string[],
  user: null as { id: string; email: string } | null,
  rpc: vi.fn(),
  advise: vi.fn(),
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
vi.mock("@/lib/ai/negotiation-advice", async () => {
  const real = await vi.importActual<typeof import("@/lib/ai/negotiation-advice")>("@/lib/ai/negotiation-advice");
  return { ...real, adviseNegotiation: h.advise };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import { AI_OFF_MESSAGE } from "@/lib/hosted/chat-copy";
import { MAX_NEGOTIATION_BASE_CHARS, MAX_NEGOTIATION_GOALS_CHARS, MAX_NEGOTIATION_OTHER_CHARS } from "@/lib/hosted/negotiation";
import { requestNegotiationAdvice } from "./negotiation-actions";

const form = (entries: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(entries)) fd.set(k, v);
  return fd;
};

/** Every store method call made through the action is recorded as "store.method". */
function recording(base: Stores): Stores {
  return new Proxy(base, {
    get(target, storeName: string) {
      const store = (target as unknown as Record<string, Record<string, unknown>>)[storeName];
      return new Proxy(store, {
        get(s, method: string) {
          const v = s[method];
          if (typeof v !== "function") return v;
          return (...args: unknown[]) => {
            h.storeCalls.push(`${storeName}.${method}`);
            return (v as (...a: unknown[]) => unknown).apply(s, args);
          };
        },
      });
    },
  });
}

let jobCount = 0;
async function ownJob(userId = "user-1", stage: PipelineStage = "offer"): Promise<number> {
  const n = jobCount++;
  const rec = await h.stores.pipeline.add(userId, { title: "UX", company: n === 0 ? "Acme" : `Acme ${n}`, employerDomain: "", postingUrl: "https://acme.test/jobs/1", source: "manual", stage, description: "posting-secret", notes: "private-note", contactName: "Sam Rivera" });
  h.storeCalls.length = 0;
  return rec.id;
}
async function saveProfile(userId = "user-1") {
  await h.stores.profile.save(userId, {
    identity: { firstName: "Ada", lastName: "Lovelace-secret", email: "ada@example.test", phone: "555-0100", city: "Queens-secret", linkedinUrl: "", portfolioUrl: "", headline: "Headline-secret" },
    education: [{ school: "Secret U", degree: "BA" }],
    experience: [{ employer: "Clinic Co", title: "UX Designer", start: "2021", end: "2024", location: "Secret City" }],
    skills: ["Figma-secret"],
    owner: { salaryExpectation: "999999" },
  } as never);
  h.storeCalls.length = 0;
}
const inputs = { base: "$95,000", other: "10 days PTO", goals: "A remote day." };

beforeEach(() => {
  h.stores = recording(memoryStores());
  h.storeCalls.length = 0;
  jobCount = 0;
  h.user = { id: "user-1", email: "friend@example.test" };
  h.rpc.mockReset();
  h.advise.mockReset();
  h.usageClientCalls = 0;
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("negotiation advice with the cap at 0 (the default)", () => {
  it("refuses with the plain AI-off message and calls nothing", async () => {
    const id = await ownJob();
    const r = await requestNegotiationAdvice(null, form({ id: String(id), ...inputs }));
    expect(r?.message).toBe(AI_OFF_MESSAGE);
    expect(r?.advice).toBeUndefined();
    expect(h.advise).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.usageClientCalls).toBe(0);
  });
});

describe("negotiation advice with a budget", () => {
  beforeEach(async () => {
    vi.stubEnv("AI_CAP_PER_USER_CENTS", "500");
    vi.stubEnv("AI_CEILING_CENTS", "5000");
    h.rpc.mockResolvedValue({ data: true, error: null });
    await saveProfile();
  });

  it("requires a signed-in user first", async () => {
    h.user = null;
    await expect(requestNegotiationAdvice(null, form({ id: "1", ...inputs }))).rejects.toThrow(/REDIRECT \/sign-in/);
    expect(h.usageClientCalls).toBe(0);
  });

  it("rejects a bad id without calling anything", async () => {
    await expect(requestNegotiationAdvice(null, form({ id: "abc", ...inputs }))).rejects.toThrow(/id/);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("user B cannot ask about user A's job; nothing is reserved or asked", async () => {
    const id = await ownJob("user-1");
    h.user = { id: "user-2", email: "other@example.test" };
    await expect(requestNegotiationAdvice(null, form({ id: String(id), ...inputs }))).rejects.toThrow(/REDIRECT \/h\/jobs$/);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.usageClientCalls).toBe(0);
    expect(h.advise).not.toHaveBeenCalled();
  });

  it("refuses a job before the interview stage before reserving anything", async () => {
    for (const stage of ["saved", "fit-checked", "applied", "replied", "closed"] as PipelineStage[]) {
      const id = await ownJob("user-1", stage);
      const r = await requestNegotiationAdvice(null, form({ id: String(id), ...inputs }));
      expect(r?.message).toMatch(/interview or offer stage/);
    }
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.usageClientCalls).toBe(0);
    expect(h.advise).not.toHaveBeenCalled();
  });

  it("refuses when the offer fields and goals are all blank, before reserving anything", async () => {
    const id = await ownJob();
    const r = await requestNegotiationAdvice(null, form({ id: String(id), base: "  ", other: "", goals: " " }));
    expect(r?.message).toMatch(/base offer, other parts of the offer, or your goals/);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.usageClientCalls).toBe(0);
    expect(h.advise).not.toHaveBeenCalled();
  });

  it("works at the interview stage too, with goals alone", async () => {
    const id = await ownJob("user-1", "interview");
    h.advise.mockResolvedValue({ ok: true, advice: "Look up pay ranges first.", actualCents: 1 });
    const r = await requestNegotiationAdvice(null, form({ id: String(id), goals: "A remote day." }));
    expect(r).toMatchObject({ status: "advised", advice: "Look up pay ranges first." });
    expect(h.advise.mock.calls[0][0]).toEqual({ job: { title: "UX", company: "Acme" }, offer: {}, goals: "A remote day." });
  });

  it("reserves for the session user, settles, returns the advice, and sends only title, company, offer and goals: nothing from the profile", async () => {
    const id = await ownJob();
    h.advise.mockResolvedValue({ ok: true, advice: "Ask about PTO.", actualCents: 1.2 });
    const r = await requestNegotiationAdvice(null, form({ id: String(id), user_id: "user-2", ...inputs }));
    expect(r).toEqual({ status: "advised", advice: "Ask about PTO." });
    expect(h.rpc).toHaveBeenCalledTimes(2);
    expect(h.rpc.mock.calls[0][1]).toMatchObject({ p_user_id: "user-1", per_user_cap: 500, ceiling: 5000 });
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ p_user_id: "user-1", actual: 2 });
    const arg = h.advise.mock.calls[0][0];
    expect(arg).toEqual({ job: { title: "UX", company: "Acme" }, offer: { base: "$95,000", other: "10 days PTO" }, goals: "A remote day." });
    for (const secret of ["Ada", "ada@example.test", "555-0100", "Lovelace-secret", "Queens-secret", "Headline-secret", "Figma-secret", "Clinic Co", "Secret U", "999999", "posting-secret", "private-note", "Sam Rivera", "friend@example.test"]) {
      expect(JSON.stringify(arg)).not.toContain(secret);
    }
  });

  it("stores nothing: the only store call on success is the ownership lookup", async () => {
    const id = await ownJob();
    h.advise.mockResolvedValue({ ok: true, advice: "Ask about PTO.", actualCents: 1 });
    await requestNegotiationAdvice(null, form({ id: String(id), ...inputs }));
    expect(h.storeCalls).toEqual(["pipeline.get"]);
  });

  it("never logs the offer, goals or advice", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
    const id = await ownJob();
    h.advise.mockResolvedValue({ ok: true, advice: "Ask about PTO.", actualCents: 1 });
    await requestNegotiationAdvice(null, form({ id: String(id), ...inputs }));
    h.advise.mockResolvedValue({ ok: false, message: "Claude's advice could not be read.", billed: true });
    await requestNegotiationAdvice(null, form({ id: String(id), ...inputs }));
    for (const s of spies) expect(s).not.toHaveBeenCalled();
    expect(readFileSync(new URL("./negotiation-actions.ts", import.meta.url), "utf8")).not.toMatch(/console\./);
  });

  it("truncates over-long fields to their caps and never echoes them", async () => {
    const id = await ownJob();
    h.advise.mockResolvedValue({ ok: false, message: "Claude returned no text.", billed: true });
    const long = (n: number) => "secret-".repeat(Math.ceil((n + 100) / 7));
    const r = await requestNegotiationAdvice(null, form({ id: String(id), base: long(MAX_NEGOTIATION_BASE_CHARS), other: long(MAX_NEGOTIATION_OTHER_CHARS), goals: long(MAX_NEGOTIATION_GOALS_CHARS) }));
    const arg = h.advise.mock.calls[0][0];
    expect(arg.offer.base.length).toBeLessThanOrEqual(MAX_NEGOTIATION_BASE_CHARS);
    expect(arg.offer.other.length).toBeLessThanOrEqual(MAX_NEGOTIATION_OTHER_CHARS);
    expect(arg.goals.length).toBeLessThanOrEqual(MAX_NEGOTIATION_GOALS_CHARS);
    expect(r?.message).not.toContain("secret-");
  });

  it("sizes the reservation from the actual input: long goals reserve more than short ones", async () => {
    h.advise.mockResolvedValue({ ok: true, advice: "ok", actualCents: 1 });
    await requestNegotiationAdvice(null, form({ id: String(await ownJob()), goals: "short" }));
    const small = h.rpc.mock.calls[0][1].est_cents as number;
    h.rpc.mockClear();
    await requestNegotiationAdvice(null, form({ id: String(await ownJob()), goals: "<".repeat(MAX_NEGOTIATION_GOALS_CHARS), other: "<".repeat(MAX_NEGOTIATION_OTHER_CHARS) }));
    expect(h.rpc.mock.calls[0][1].est_cents as number).toBeGreaterThan(small);
  });

  it("does not ask the model when the reservation is refused", async () => {
    const id = await ownJob();
    h.rpc.mockResolvedValue({ data: false, error: null });
    const r = await requestNegotiationAdvice(null, form({ id: String(id), ...inputs }));
    expect(r?.message).toMatch(/not available/);
    expect(h.advise).not.toHaveBeenCalled();
  });

  it("an unusable reply is a plain message, settled at its actual cost", async () => {
    const id = await ownJob();
    h.advise.mockResolvedValue({ ok: false, message: "Claude's advice could not be read. Try again.", actualCents: 2.4, billed: true });
    const r = await requestNegotiationAdvice(null, form({ id: String(id), ...inputs }));
    expect(r).toEqual({ message: "Claude's advice could not be read. Try again." });
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 3 });
  });

  it("settles a billed failure with unknown usage at the reservation, never 0", async () => {
    const id = await ownJob();
    h.advise.mockResolvedValue({ ok: false, message: "Claude declined.", billed: true });
    await requestNegotiationAdvice(null, form({ id: String(id), ...inputs }));
    const { reserved, actual } = h.rpc.mock.calls[1][1] as { reserved: number; actual: number };
    expect(actual).toBe(reserved);
    expect(actual).toBeGreaterThan(0);
  });

  it("settles 0 when no response arrived", async () => {
    const id = await ownJob();
    h.advise.mockResolvedValue({ ok: false, message: "Could not reach Anthropic. Try again shortly." });
    await requestNegotiationAdvice(null, form({ id: String(id), ...inputs }));
    expect(h.rpc.mock.calls[1][1]).toMatchObject({ actual: 0 });
  });
});

describe("the app never sends", () => {
  it("the action and model modules import no email, messaging or fetch client", () => {
    for (const f of ["./negotiation-actions.ts", "../../../lib/ai/negotiation-advice.ts"]) {
      const src = readFileSync(new URL(f, import.meta.url), "utf8");
      expect(src).not.toMatch(/nodemailer|sendgrid|resend|twilio|smtp|gmail|\bfetch\(|axios/i);
    }
  });
});
