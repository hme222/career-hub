/** Portfolio visits via the Vercel Web Analytics API. */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export type DayRow = { day: string; pageviews: number; visitors: number };

export type PortfolioStats = {
  /** Page views in the window. */
  pageviews: number;
  /** Sum of each day's unique visitors, so someone who returns on two days counts twice. */
  visitors: number;
  daily: DayRow[];
  /** Every day kept on this Mac, oldest first. Vercel's Hobby plan only returns 31 days, so history is saved as it is read. */
  history: DayRow[];
  topRoutes: { label: string; pageviews: number }[];
  /** All page paths seen (up to 100), for the case-study share. */
  paths: { label: string; pageviews: number }[];
  topReferrers: { label: string; pageviews: number }[];
  countries: { label: string; visitors: number; pageviews: number }[];
};

const HISTORY = path.join(process.cwd(), ".data", "portfolio-daily.json");

async function mergeHistory(rows: DayRow[]): Promise<DayRow[]> {
  let saved: DayRow[] = [];
  try {
    saved = JSON.parse(await readFile(HISTORY, "utf8")) as DayRow[];
  } catch {
    // first run
  }
  const byDay = new Map(saved.map((r) => [r.day, r]));
  const today = new Date().toISOString().slice(0, 10);
  for (const r of rows) if (r.day < today || !byDay.has(r.day)) byDay.set(r.day, r);
  const merged = [...byDay.values()].toSorted((a, b) => a.day.localeCompare(b.day));
  try {
    await mkdir(path.dirname(HISTORY), { recursive: true });
    await writeFile(HISTORY, JSON.stringify(merged), { mode: 0o600 });
  } catch {
    // read-only disk: the dashboard still works without saved history
  }
  return merged;
}

export function vercelConfigured(): boolean {
  return Boolean(process.env.VERCEL_TOKEN && process.env.VERCEL_PROJECT_ID);
}

async function query(kind: string, extra: Record<string, string>) {
  const p = new URLSearchParams({ projectId: process.env.VERCEL_PROJECT_ID ?? "", ...extra });
  if (process.env.VERCEL_TEAM_ID) p.set("teamId", process.env.VERCEL_TEAM_ID);
  else if (process.env.VERCEL_TEAM_SLUG) p.set("slug", process.env.VERCEL_TEAM_SLUG);
  const res = await fetch(`https://api.vercel.com/v1/query/web-analytics/${kind}?${p}`, {
    headers: { Authorization: `Bearer ${process.env.VERCEL_TOKEN}` },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  }).catch((e: unknown) => {
    if (e instanceof Error && e.name === "TimeoutError") throw new Error("Vercel Analytics did not answer within 10 seconds");
    throw e;
  });
  if (!res.ok) throw new Error(`Vercel Analytics error ${res.status}`);
  return (await res.json()).data;
}

export async function getPortfolioStats(days = 30): Promise<PortfolioStats> {
  const until = new Date();
  const since = new Date(until.getTime() - days * 86_400_000);
  const range = {
    since: since.toISOString().slice(0, 10),
    until: until.toISOString().slice(0, 10),
  };
  const [daily, routes, paths, refs, countries] = await Promise.all([
    query("visits/aggregate", { ...range, by: "day" }),
    query("visits/aggregate", { ...range, by: "requestPath", limit: "5" }),
    query("visits/aggregate", { ...range, by: "requestPath", limit: "100" }),
    query("visits/aggregate", { ...range, by: "referrerHostname", limit: "20" }),
    query("visits/aggregate", { ...range, by: "country", limit: "5" }),
  ]);
  const rows = (daily as { timestamp: string; pageviews: number; visitors: number }[]).map(
    (r) => ({ day: r.timestamp.slice(0, 10), pageviews: r.pageviews, visitors: r.visitors }),
  );
  const history = await mergeHistory(rows);
  const pathRows = (paths as { requestPath: string; pageviews: number }[]).map((r) => ({ label: r.requestPath || "(none)", pageviews: r.pageviews }));
  return {
    pageviews: rows.reduce((a, r) => a + r.pageviews, 0),
    visitors: rows.reduce((a, r) => a + r.visitors, 0),
    daily: rows,
    history,
    paths: pathRows,
    countries: (countries as { country: string; visitors: number; pageviews: number }[]).map((r) => ({ label: r.country || "Unknown", visitors: r.visitors, pageviews: r.pageviews })),
    topRoutes: (routes as { requestPath: string; pageviews: number }[]).map((r) => ({
      label: r.requestPath || "(none)",
      pageviews: r.pageviews,
    })),
    topReferrers: (refs as { referrerHostname: string; pageviews: number }[]).map((r) => ({
      label: r.referrerHostname || "Direct",
      pageviews: r.pageviews,
    })),
  };
}
