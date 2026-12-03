import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { checklist } from "@/lib/mcp/checklist";
import { fullReview, type ReviewSite } from "@/lib/mcp/review";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { failure, noStore } from "@/lib/security/site-request";

/** The signed-in user's view of what a connected AI can read for one website. Counts and dates only. */
export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const domain = (new URL(request.url).searchParams.get("domain") || "").toLowerCase().slice(0, 253);
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) return failure("Website not found.", 404);
  const limit = await consumeRateLimit(db, "mcp-data", session.user.id, 60, 10 * 60_000);
  if (!limit.allowed) return failure("Too many requests. Please wait a few minutes.", 429, { "Retry-After": String(limit.retryAfterSeconds) });
  const review = await fullReview(db, website as unknown as ReviewSite);
  return Response.json({ domain, verified: review.website.verified, items: checklist(domain, review.areas) }, { headers: noStore });
}
