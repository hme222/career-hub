import { exportMyData } from "../actions";

/** "Download my data": the signed-in user's JSON export as an attachment. exportMyData runs requireUser first (redirects to /sign-in). */
export async function GET(): Promise<Response> {
  const body = await exportMyData();
  const day = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="my-hub-data-${day}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
