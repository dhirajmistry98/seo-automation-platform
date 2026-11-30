import { timingSafeEqual } from "node:crypto";
import clientPromise from "@/lib/mongodb";
import { ensureSeoIndexes } from "@/lib/seo/indexes";
import { processClientReport } from "@/lib/seo/report-worker";
export const maxDuration = 90;
export async function POST(request: Request) {
  const expected = Buffer.from(process.env.CRON_SECRET || "");
  const supplied = Buffer.from(request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "");
  if (expected.length < 32 || supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) return Response.json({ error: "A valid CRON_SECRET bearer token is required." }, { status: 401 });
  const db = (await clientPromise).db(); await ensureSeoIndexes(db);
  const result = await processClientReport(db);
  return Response.json(result, { status: result.status === "failed" ? 502 : 200, headers: { "Cache-Control": "no-store" } });
}
