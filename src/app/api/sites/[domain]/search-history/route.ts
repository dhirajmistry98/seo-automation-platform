import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { guardSitePost, failure, noStore } from "@/lib/security/site-request";
import { aggregate, compare, syncSearchHistory, type Aggregate, type Day } from "@/lib/seo/search-history";

/** Saved Search Console history (all days since the site was connected) and the latest breakdowns. */
export const maxDuration = 60;
type Context = { params: Promise<{ domain: string }> };
const AGGREGATES: Aggregate[] = ["daily", "weekly", "monthly"];
const PERIODS: Record<string, number> = { "28": 28, "90": 90, "365": 365, all: 0 };

export async function GET(request: Request, context: Context) {
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) return failure("Website not found.", 404);
  const params = new URL(request.url).searchParams;
  const by = AGGREGATES.find((item) => item === params.get("aggregate")) ?? "daily";
  const period = params.get("period") ?? "all";
  const length = PERIODS[period] ?? 0;
  const scope = { organizationId: website.organizationId, websiteDomain: domain };
  const days = (await db.collection("seo_search_history").find(scope, { projection: { _id: 0, date: 1, clicks: 1, impressions: 1, position: 1 } }).sort({ date: 1 }).toArray()) as unknown as Day[];
  const breakdowns = await db.collection("seo_search_breakdowns").findOne(scope, { projection: { _id: 0, organizationId: 0 } });
  if (!days.length) return Response.json({ days: 0, series: [], summary: null, breakdowns, syncedAt: website.searchHistorySyncedAt ?? null }, { headers: noStore });
  const last = days.at(-1)!.date;
  const first = length ? new Date(Date.parse(last) - (length - 1) * 86_400_000).toISOString().slice(0, 10) : days[0].date;
  const shown = days.filter((day) => day.date >= first);
  return Response.json({
    days: days.length, firstDate: days[0].date, lastDate: last, period, aggregate: by,
    series: aggregate(shown, by), summary: compare(days, first, last), breakdowns,
    syncedAt: website.searchHistorySyncedAt ?? null,
  }, { headers: noStore });
}

export async function POST(request: Request, context: Context) {
  const guard = await guardSitePost(request, context.params, { permission: "reports.read", bucket: "search-history", limit: 10, allowEmptyBody: true });
  if (guard.response) return guard.response;
  try {
    const result = await syncSearchHistory(guard.db, guard.website, guard.domain);
    if (!result.ok) return failure(result.message, result.status === "api_error" ? 502 : 409);
    return Response.json(result, { headers: noStore });
  } catch (error) {
    return failure(error instanceof Error ? error.message : "Search Console could not be read.", 502);
  }
}
