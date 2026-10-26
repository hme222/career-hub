import { NextResponse } from "next/server";
import { endSession } from "@/lib/dashboard/session";

export async function POST(request: Request) {
  await endSession();
  return NextResponse.redirect(new URL("/dashboard", request.url), 303);
}
