import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { runAutoFix } from "@/lib/agent/autofix";
import type { Site } from "@/lib/agent/proposals";

export const maxDuration = 300;
function authorized(request: Request) {
  const secret = process.env.CRON_SECRET || "";
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (secret.length < 32 || supplied.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(secret), Buffer.from(supplied));
}

/** Fixes one website's next batch (up to 10 pages) for sites that turned Auto-fix on. Called by the scheduler every 15 minutes. */
export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "A valid CRON_SECRET bearer token is required." }, { status: 401 });
  const db = (await clientPromise).db();
  const now = new Date();
  // Claim the site by moving its next run forward, so two scheduler calls never work on the same site.
  const claimed = await db.collection("websites").findOneAndUpdate(
    { active: { $ne: false }, verifiedAt: { $exists: true }, "autoFix.enabled": true, "autoFix.nextRunAt": { $lte: now } },
    { $set: { "autoFix.nextRunAt": new Date(now.getTime() + 20 * 60_000) } },
    { sort: { "autoFix.nextRunAt": 1 }, returnDocument: "after" },
  );
  const site = (claimed && "value" in claimed ? claimed.value : claimed) as (Site & { _id: unknown }) | null;
  if (!site) return NextResponse.json({ processed: false, message: "No Auto-fix work is due." });
  try {
    const run = await runAutoFix(db, site);
    // More pages probably remain after a productive batch; a quiet site is checked again in a few hours.
    const next = new Date(Date.now() + (run.proposed > 0 ? 5 : 360) * 60_000);
    await db.collection("websites").updateOne({ _id: site._id as never }, { $set: { "autoFix.nextRunAt": next, "autoFix.lastRunAt": new Date() } });
    return NextResponse.json({ processed: true, domain: site.domain, applied: run.applied, verified: run.verified, held: run.heldForPerson.length, note: run.note });
  } catch (error) {
    console.error("auto-fix failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ processed: true, domain: site.domain, error: "Auto-fix failed; it will retry." }, { status: 500 });
  }
}
