import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { claimJob, ensureJobIndexes, workerAuthorized, type JobType } from "@/lib/agent/jobs";
import { readJsonLimited } from "@/lib/security/request";

export const maxDuration = 30;
const noStore = { "Cache-Control": "no-store" };

/** The worker polls here. It authenticates with WORKER_SECRET and only ever sees job payloads. */
export async function POST(request: Request) {
  if (!workerAuthorized(request)) return NextResponse.json({ error: "Unauthorized." }, { status: 401, headers: noStore });
  const parsed = await readJsonLimited<{ types?: unknown }>(request, 2_048);
  if (!parsed.ok) return NextResponse.json({ error: "Invalid request." }, { status: parsed.status, headers: noStore });
  const types = (Array.isArray(parsed.value.types) ? parsed.value.types : []).filter((t): t is JobType => t === "skill_script" || t === "site_test");
  if (!types.length) return NextResponse.json({ error: "Pass the job types this worker can run." }, { status: 400, headers: noStore });
  const db = (await clientPromise).db();
  await ensureJobIndexes(db).catch(() => undefined);
  const job = await claimJob(db, types);
  return NextResponse.json({ job }, { headers: noStore });
}
