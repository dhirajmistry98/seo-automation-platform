import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { isSameOriginRequest, sameOriginError } from "@/lib/security/request";
import { dataForSeoMode } from "@/lib/integrations/dataforseo";
import { fetchBacklinkSummary } from "@/lib/integrations/dataforseo-backlinks";

export const maxDuration = 45;
const noStore = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: noStore });
type Context = { params: Promise<{ domain: string }> };

async function access(context: Context, permission: "reports.read" | "research.run") {
  const session = await auth();
  if (!session?.user?.id) return { response: fail("Authentication required.", 401) };
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, permission);
  if (!website) return { response: fail("Website not found.", 404) };
  return { db, website, domain, userId: session.user.id };
}

export async function GET(_request: Request, context: Context) {
  const found = await access(context, "reports.read");
  if (found.response) return found.response;
  const report = await found.db.collection("seo_research_reports").findOne(
    { organizationId: found.website.organizationId, websiteDomain: found.domain, kind: "backlinks" },
    { sort: { fetchedAt: -1 }, projection: { _id: 0, provider: 1, mode: 1, result: 1, fetchedAt: 1, costUsd: 1 } },
  );
  return Response.json({ configured: Boolean(dataForSeoMode()), mode: dataForSeoMode(), report: report ?? null }, { headers: noStore });
}

export async function POST(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const found = await access(context, "research.run");
  if (found.response) return found.response;
  if (!found.website.verifiedAt) return fail("Verify website ownership before running a backlink report.", 403);
  const mode = dataForSeoMode();
  if (!mode) return fail("Configure DataForSEO credentials and mode to run a backlink summary.", 503);
  const scope = { organizationId: found.website.organizationId, websiteDomain: found.domain, kind: "backlinks", mode };
  const cached = await found.db.collection("seo_research_reports").findOne({ ...scope, fetchedAt: { $gte: new Date(Date.now() - 24 * 60 * 60_000) } }, { sort: { fetchedAt: -1 }, projection: { _id: 0, provider: 1, mode: 1, result: 1, fetchedAt: 1, costUsd: 1 } });
  if (cached) return Response.json({ report: cached, cached: true }, { headers: noStore });
  for (const [bucket, identity, max] of [["dataforseo-backlinks-workspace", String(found.website.organizationId), 5], ["dataforseo-backlinks-all", "all", 100]] as const) {
    const allowed = await consumeRateLimit(found.db, bucket, identity, max, 24 * 60 * 60_000);
    if (!allowed.allowed) return fail("Daily backlink provider limit reached. Try again tomorrow.", 429);
  }
  try {
    const { summary, costUsd } = await fetchBacklinkSummary(found.domain, mode);
    const report = { ...scope, ownerId: found.userId, targetDomain: found.domain, provider: "DataForSEO", result: [summary], costUsd, fetchedAt: new Date() };
    await found.db.collection("seo_research_reports").insertOne(report);
    return Response.json({ report: { provider: report.provider, mode, result: report.result, costUsd, fetchedAt: report.fetchedAt }, cached: false }, { headers: noStore });
  } catch {
    return fail("The backlink provider could not complete this report. No figures were saved.", 502);
  }
}
