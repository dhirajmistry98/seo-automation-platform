import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { KeywordGoalError, analyzeKeywordGoal, parseUrl } from "@/lib/seo/keyword-goal";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { isSameOriginRequest, readJsonLimited, sameOriginError } from "@/lib/security/request";

export const maxDuration = 60;
const noStore = { "Cache-Control": "no-store" };
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: noStore });

/** GET: this user's saved keyword targets with their score/position history. */
export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return fail("Authentication required.", 401);
  const db = (await clientPromise).db();
  const targets = await db.collection("keyword_targets").find({ userId: session.user.id }, { projection: { _id: 0, url: 1, keyword: 1, history: { $slice: -12 }, updatedAt: 1 } }).sort({ updatedAt: -1 }).limit(30).toArray();
  return NextResponse.json({ targets }, { headers: noStore });
}

/** POST { url, keyword }: analyze how well a live page targets a keyword and how to rank higher for it. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const session = await auth();
  if (!session?.user?.id) return fail("Sign in to optimize a page.", 401);
  const parsed = await readJsonLimited<{ url?: unknown; keyword?: unknown }>(request, 4_096);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const url = parseUrl(parsed.value.url);
  if (!url) return fail("Enter the full address of the page you want to rank, e.g. https://example.com/services.");
  const keyword = typeof parsed.value.keyword === "string" ? parsed.value.keyword.trim().replace(/\s+/g, " ") : "";
  if (keyword.length < 2 || keyword.length > 100) return fail("Enter the keyword you want this page to rank for (2–100 characters).");

  const db = (await clientPromise).db();
  const limit = await consumeRateLimit(db, "keyword-optimizer", session.user.id, 30, 60 * 60_000);
  if (!limit.allowed) return fail(`You have run 30 analyses this hour. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`, 429);

  try {
    const result = await analyzeKeywordGoal(db, session.user.id, url, keyword);
    // Side-by-side comparison with Google's live top 10 needs a paid data source, so it is not offered; the real
    // position comes from the site's own Search Console data.
    const topResults = { status: "unavailable" as const, message: "Comparing your page with Google's live top 10 is not available in free mode. Your real position comes from Search Console." };
    return NextResponse.json({ ...result, topResults }, { headers: noStore });
  } catch (error) {
    if (error instanceof KeywordGoalError) return fail(error.message, error.status);
    console.error("Keyword optimizer failed:", error);
    return fail("The analysis failed. Please try again.", 502);
  }
}
