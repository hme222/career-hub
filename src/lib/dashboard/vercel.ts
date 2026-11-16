/** Portfolio visits via the Vercel Web Analytics API. */

export type PortfolioStats = {
  pageviews: number;
  visitors: number;
  daily: { day: string; pageviews: number; visitors: number }[];
  topRoutes: { label: string; pageviews: number }[];
  topReferrers: { label: string; pageviews: number }[];
};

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
  const [daily, routes, refs] = await Promise.all([
    query("visits/aggregate", { ...range, by: "day" }),
    query("visits/aggregate", { ...range, by: "requestPath", limit: "5" }),
    query("visits/aggregate", { ...range, by: "referrerHostname", limit: "5" }),
  ]);
  const rows = (daily as { timestamp: string; pageviews: number; visitors: number }[]).map(
    (r) => ({ day: r.timestamp.slice(0, 10), pageviews: r.pageviews, visitors: r.visitors }),
  );
  return {
    pageviews: rows.reduce((a, r) => a + r.pageviews, 0),
    visitors: rows.reduce((a, r) => a + r.visitors, 0),
    daily: rows,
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
