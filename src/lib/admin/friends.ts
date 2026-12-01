import "server-only";
import { CAP_ENV, parseCapCents } from "@/lib/hosted/cap";
import { listAllUsers, normalizeEmail, readEnv, step, StepError, type AdminClient } from "./supabase-admin";

/**
 * Data for the owner hub's Friends page (/admin). Owner-only and server-only: it uses the service-role
 * key on Hillary's machine, the same way scripts/hosted-admin.ts does. The page and its Server Actions
 * check the owner session before calling anything here. Sends nothing to anyone.
 */

export type FriendStatus = "invited" | "joined" | "revoked";
export type FriendRow = {
  email: string;
  status: FriendStatus;
  /** True when an invite row exists, so the invite can be revoked. */
  invited: boolean;
  joinedAt: string | null;
  lastSignInAt: string | null;
  userId: string | null;
};
/** A cap as read on this machine: whole cents, missing, or set to something that is not a whole number. */
export type Cap = { kind: "cents"; cents: number } | { kind: "missing" } | { kind: "invalid" };
export type Caps = { perUser: Cap; ceiling: Cap };
export type FriendsData = {
  rows: FriendRow[];
  /** One line per joined person (auth user), this month's AI spend in cents. */
  spend: { email: string; cents: number }[];
  /** Spend by user ids not in the auth list (should not happen; counted so the total stays true). */
  unlistedCents: number;
  retiredCents: number;
  totalCents: number;
  caps: Caps;
};

type Row = Record<string, unknown>;

function cents(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function formatCents(c: number): string {
  return `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** The UTC month, as stored in ai_usage and used by `npm run hosted-admin -- usage`. */
export function utcMonth(now: Date): string {
  return now.toISOString().slice(0, 7);
}

export function formatDay(iso: string | null | undefined, timeZone?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone });
}

function readCap(value: string | undefined): Cap {
  if (!value?.trim()) return { kind: "missing" };
  const cents = parseCapCents(value);
  return cents === null ? { kind: "invalid" } : { kind: "cents", cents };
}

/** Caps as read on this machine, never a made-up figure. cap.ts reads missing and invalid as 0 (AI off). */
export function capsFromEnv(env: Record<string, string | undefined>): Caps {
  return { perUser: readCap(env[CAP_ENV.perUser]), ceiling: readCap(env[CAP_ENV.ceiling]) };
}

export function capText(cap: Cap): string {
  if (cap.kind === "cents") return formatCents(cap.cents);
  if (cap.kind === "missing") return "not set (reads as $0: AI off)";
  return "not a whole number of cents (reads as $0: AI off)";
}

export function capCents(cap: Cap): number | null {
  return cap.kind === "cents" ? cap.cents : null;
}

/** Share of the cap used, 0 to 100, or null when there is no cap to measure against. */
export function meterPercent(spent: number, cap: number | null): number | null {
  if (cap === null || cap <= 0) return null;
  return Math.min(100, Math.max(0, Math.round((spent / cap) * 100)));
}

/** Where friends sign in: the hosted site's /sign-in when its URL is known here, else plain words. */
export function signInWhere(env: Record<string, string | undefined>): string {
  const fallback = "the hub's sign-in page";
  const raw = env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return fallback;
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return fallback;
    if (["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return fallback;
    return `${url.origin}/sign-in`;
  } catch {
    return fallback;
  }
}

export function buildFriends(input: {
  invites: Row[];
  users: { id: string; email?: string | null; created_at?: string | null; last_sign_in_at?: string | null }[];
  usage: Row[];
  retired: Row[];
  caps: Caps;
}): FriendsData {
  const users = input.users
    .filter((u) => u.email)
    .map((u) => ({ id: u.id, email: String(u.email).toLowerCase(), created_at: u.created_at ?? null, last_sign_in_at: u.last_sign_in_at ?? null }));
  const byEmail = new Map(users.map((u) => [u.email, u]));
  const invited = new Set(input.invites.map((r) => String(r.email ?? "").toLowerCase()).filter(Boolean));

  const rows: FriendRow[] = [];
  for (const email of invited) {
    const u = byEmail.get(email);
    rows.push({
      email,
      status: u ? "joined" : "invited",
      invited: true,
      joinedAt: u?.created_at ?? null,
      lastSignInAt: u?.last_sign_in_at ?? null,
      userId: u?.id ?? null,
    });
  }
  for (const u of users) {
    if (invited.has(u.email)) continue;
    rows.push({ email: u.email, status: "revoked", invited: false, joinedAt: u.created_at, lastSignInAt: u.last_sign_in_at, userId: u.id });
  }
  rows.sort((a, b) => a.email.localeCompare(b.email));

  const perUser = new Map<string, number>();
  for (const r of input.usage) perUser.set(String(r.user_id), (perUser.get(String(r.user_id)) ?? 0) + cents(r.cents));
  const known = new Set(users.map((u) => u.id));
  const spend = users.map((u) => ({ email: u.email, cents: perUser.get(u.id) ?? 0 })).sort((a, b) => a.email.localeCompare(b.email));
  const unlistedCents = [...perUser].filter(([id]) => !known.has(id)).reduce((n, [, c]) => n + c, 0);
  const retiredCents = input.retired.reduce((n, r) => n + cents(r.cents), 0);
  const totalCents = spend.reduce((n, s) => n + s.cents, 0) + unlistedCents + retiredCents;

  return { rows, spend, unlistedCents, retiredCents, totalCents, caps: input.caps };
}

export type FriendsPage =
  | { kind: "setup"; missing: string[] }
  | { kind: "error"; step: string }
  | { kind: "ok"; month: string; data: FriendsData };

/** Reads everything the page shows. Missing env names variables only; a failed read names only the step. */
export async function loadFriendsPage(opts: {
  env: Record<string, string | undefined>;
  makeClient: (url: string, key: string) => AdminClient;
  now: Date;
  capsEnv?: Record<string, string | undefined>;
}): Promise<FriendsPage> {
  const env = readEnv(opts.env);
  if (!env.ok) return { kind: "setup", missing: env.missing };
  let client: AdminClient;
  try {
    client = opts.makeClient(env.url, env.key);
  } catch {
    return { kind: "error", step: "connect" };
  }
  const month = utcMonth(opts.now);
  try {
    const { data: invites } = await step("read invites", () => client.from("invites").select("email"));
    const users = await listAllUsers(client);
    const { data: usage } = await step("read ai usage", () => client.from("ai_usage").select("user_id, cents").eq("month", month));
    const { data: retired } = await step("read retired ai usage", () => client.from("ai_usage_retired").select("month, cents").eq("month", month));
    const caps = capsFromEnv(opts.capsEnv ?? opts.env);
    return { kind: "ok", month, data: buildFriends({ invites: invites ?? [], users, usage: usage ?? [], retired: retired ?? [], caps }) };
  } catch (e) {
    return { kind: "error", step: e instanceof StepError ? e.step : "read" };
  }
}

export type ActionResult = { ok: boolean; message: string };

const INVALID = "Give a valid email address.";

/** Adds an invite row. Already invited is a no-op. Nothing is sent: the message says so. */
export async function addInvite(client: AdminClient, raw: string | null | undefined, signInAt: string): Promise<ActionResult> {
  const email = normalizeEmail(raw);
  if (!email) return { ok: false, message: INVALID };
  try {
    const { data } = await step("read invites", () => client.from("invites").select("email").eq("email", email));
    if (data && data.length > 0) return { ok: true, message: `${email} is already invited. No change.` };
    await step("add invite", () => client.from("invites").insert({ email }));
  } catch {
    return { ok: false, message: "Couldn't add the invite just now. Nothing was sent. Try again." };
  }
  return { ok: true, message: `Added. Nothing was sent: tell ${email} yourself that they can sign in at ${signInAt}.` };
}

/** Removes the invite row only. The account and its data stay; deleting is a Terminal command. */
export async function revokeInvite(client: AdminClient, raw: string | null | undefined): Promise<ActionResult> {
  const email = normalizeEmail(raw);
  if (!email) return { ok: false, message: INVALID };
  try {
    // Read first so the message never claims a removal that did not happen (stale tab, or the CLI got there first).
    const { data } = await step("read invites", () => client.from("invites").select("email").eq("email", email));
    if (!data || data.length === 0) return { ok: true, message: `There was no invite for ${email}. No change.` };
    await step("remove invite", () => client.from("invites").delete().eq("email", email));
  } catch {
    return { ok: false, message: "Couldn't remove the invite just now. Try again." };
  }
  return {
    ok: true,
    message: `Removed the invite for ${email}. They can no longer sign in to the hub, but they keep their account and data. Nothing was sent.`,
  };
}
