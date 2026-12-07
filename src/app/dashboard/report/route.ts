import { openPipeline } from "@/lib/jobs/pipeline";
import { buildWeeklyReport } from "@/lib/dashboard/report";
import { isOwnerSignedIn } from "@/lib/dashboard/session";

/** The weekly search report as a Markdown download. Owner only; built from the pipeline by code, no model call. */
export async function GET(): Promise<Response> {
  if (!(await isOwnerSignedIn())) return new Response("Not found", { status: 404 });
  const today = new Date().toISOString().slice(0, 10);
  const db = openPipeline();
  let jobs;
  try {
    jobs = db.list();
  } finally {
    db.close();
  }
  const body = buildWeeklyReport(jobs, today);
  return new Response(body, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="job-search-report-${today}.md"`,
      "Cache-Control": "no-store",
    },
  });
}
