import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { completeJob, workerAuthorized, type JobFileInput } from "@/lib/agent/jobs";
import { readJsonLimited } from "@/lib/security/request";

export const maxDuration = 60;
const noStore = { "Cache-Control": "no-store" };

export async function POST(request: Request, context: { params: Promise<{ jobId: string }> }) {
  if (!workerAuthorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401, headers: noStore });
  const { jobId } = await context.params;
  const parsed = await readJsonLimited<{ claimToken?: unknown; ok?: unknown; result?: unknown; error?: unknown; files?: unknown }>(request, 12_000_000);
  if (!parsed.ok) return NextResponse.json({ error: "Invalid request." }, { status: parsed.status, headers: noStore });
  const { claimToken, ok, result, error, files } = parsed.value;
  if (typeof claimToken !== "string" || typeof ok !== "boolean" || !/^[0-9a-f-]{36}$/.test(jobId)) return NextResponse.json({ error: "Invalid request." }, { status: 400, headers: noStore });
  const safeFiles = (Array.isArray(files) ? files : []).filter((f): f is JobFileInput => !!f && typeof f.name === "string" && typeof f.base64 === "string");
  const db = (await clientPromise).db();
  const done = await completeJob(db, jobId, claimToken, { ok, result, error: typeof error === "string" ? error : undefined, files: safeFiles });
  return NextResponse.json({ completed: done }, { status: done ? 200 : 409, headers: noStore });
}
