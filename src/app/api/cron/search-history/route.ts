import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { syncSearchHistory } from "@/lib/seo/search-history";

/** Saves the newest Search Console days for one website per call, once a day per site, so history keeps growing. */
export const maxDuration = 90;
const DAY = 86_400_000;

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET || "";
  const supplied = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") || "";
  if (secret.length < 32 || supplied.length !== secret.length) return false;
  return timingSafeEqual(Buffer.from(secret), Buffer.from(supplied));
}

export async function POST(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "A valid CRON_SECRET bearer token is required." }, { status: 401 });
  const db = (await clientPromise).db();
  const now = new Date();
  // Only sites that already synced once (the user connected and opened the report) are kept up to date.
  const claimed = await db.collection("websites").findOneAndUpdate(
    { active: { $ne: false }, searchHistorySyncedAt: { $lt: new Date(now.getTime() - DAY) }, $or: [{ searchHistoryAttemptAt: { $lt: new Date(now.getTime() - 6 * 3600_000) } }, { searchHistoryAttemptAt: { $exists: false } }] },
    { $set: { searchHistoryAttemptAt: now } },
    { sort: { searchHistorySyncedAt: 1 }, returnDocument: "after" },
  );
  const site = claimed && "value" in claimed ? claimed.value : claimed;
  if (!site) return NextResponse.json({ processed: false, message: "No Search Console history is due." });
  const domain = String(site.domain || "").toLowerCase();
  try {
    const result = await syncSearchHistory(db, site, domain);
    return NextResponse.json({ processed: true, domain, ...(result.ok ? { added: result.added } : { skipped: result.message }) });
  } catch (error) {
    return NextResponse.json({ processed: true, domain, skipped: error instanceof Error ? error.message.slice(0, 200) : "Sync failed." });
  }
}
