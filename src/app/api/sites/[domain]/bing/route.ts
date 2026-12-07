import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { guardSitePost, failure, noStore } from "@/lib/security/site-request";
import { ensureSeoIndexes } from "@/lib/seo/indexes";
import { decryptGoogleSecret as decryptSecret, encryptGoogleSecret as encryptSecret } from "@/lib/integrations/google";
import { BingError, bingCall, feeds, findBingSite, isBingKey, sameHost, summarize, traffic } from "@/lib/integrations/bing";

export const maxDuration = 60;
type Context = { params: Promise<{ domain: string }> };
const COLLECTION = "seo_bing_connections";
const ACTIONS = ["connect", "disconnect", "performance", "sitemaps", "submit-sitemap", "submit-url"];
const ok = (data: unknown) => Response.json(data, { headers: noStore });

/** Connection status only. The stored key is never sent back. */
export async function GET(_request: Request, context: Context) {
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const query = new URL(_request.url).searchParams;
  const verify = query.get("verify") === "1";
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, verify ? "integrations.manage" : "reports.read");
  if (!website) return failure("Website not found.", 404);
  if (query.get("action") === "performance") {
    await ensureSeoIndexes(db);
    const saved = await db.collection("seo_bing_performance_reports").findOne({ organizationId: website.organizationId, websiteDomain: domain }, { projection: { report: 1, _id: 0 } });
    return ok({ report: saved?.report ?? null });
  }
  const saved = await db.collection(COLLECTION).findOne({ organizationId: website.organizationId, websiteDomain: domain });
  if (!saved || !verify) return ok({ connected: Boolean(saved), siteUrl: saved?.siteUrl ?? null });
  let key: string;
  try { key = decryptSecret(String(saved.keyEncrypted)); }
  catch { return ok({ connected: false, needsReconnect: true, siteUrl: saved.siteUrl ?? null }); }
  try {
    const siteUrl = findBingSite(await bingCall("GetUserSites", key), domain);
    return ok({ connected: Boolean(siteUrl), needsReconnect: !siteUrl, siteUrl: siteUrl ?? saved.siteUrl ?? null });
  } catch (error) {
    if (error instanceof BingError && error.status === 400) return ok({ connected: false, needsReconnect: true, siteUrl: saved.siteUrl ?? null });
    return ok({ connected: true, checkFailed: true, siteUrl: saved.siteUrl ?? null });
  }
}

export async function POST(request: Request, context: Context) {
  const action = new URL(request.url).searchParams.get("action") ?? "";
  if (!ACTIONS.includes(action)) return failure("Unknown action.", 400);
  // Reading reports needs less access than changing the connection or sending addresses to Bing.
  const reading = action === "performance" || action === "sitemaps";
  const guard = await guardSitePost<Record<string, unknown>>(request, context.params, { permission: reading ? "reports.read" : "integrations.manage", bucket: "bing", limit: 40 });
  if (guard.response) return guard.response;
  const { db, website, domain, body, userId } = guard;
  const scope = { organizationId: website.organizationId, websiteDomain: domain };
  const connections = db.collection(COLLECTION);

  try {
    if (action === "connect") {
      if (!website.verifiedAt) return failure("Verify ownership of this website first.", 403);
      const apiKey = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
      if (!isBingKey(apiKey)) return failure("Paste the API key from Bing Webmaster Tools.", 400);
      const siteUrl = findBingSite(await bingCall("GetUserSites", apiKey), domain);
      if (!siteUrl) return failure(`This key has no verified Bing site for ${domain}. Add and verify it in Bing Webmaster Tools first.`, 409);
      await ensureSeoIndexes(db);
      await connections.updateOne(scope, { $set: { siteUrl, keyEncrypted: encryptSecret(apiKey), connectedBy: userId, connectedAt: new Date() } }, { upsert: true });
      return ok({ connected: true, siteUrl });
    }
    if (action === "disconnect") { await connections.deleteOne(scope); return ok({ connected: false }); }

    const saved = await connections.findOne(scope);
    if (!saved) return failure("Connect Bing for this website first.", 409);
    const key = decryptSecret(String(saved.keyEncrypted)), siteUrl = String(saved.siteUrl);
    const query = { siteUrl };
    if (action === "performance") {
      const [queries, pages, daily] = await Promise.all([bingCall("GetQueryStats", key, { query }), bingCall("GetPageStats", key, { query }), bingCall("GetRankAndTrafficStats", key, { query })]);
      await ensureSeoIndexes(db);
      const generatedAt = new Date();
      const report = { queries: summarize(queries), pages: summarize(pages), traffic: traffic(daily), generatedAt: generatedAt.toISOString() };
      await db.collection("seo_bing_performance_reports").updateOne(
        scope,
        { $set: { ...scope, report, generatedAt } },
        { upsert: true },
      );
      return ok(report);
    }
    if (action === "sitemaps") {
      const [list, quota] = await Promise.all([bingCall("GetFeeds", key, { query }), bingCall("GetUrlSubmissionQuota", key, { query })]);
      const left = quota as { DailyQuota?: number; MonthlyQuota?: number } | null;
      return ok({ sitemaps: feeds(list), quota: { daily: left?.DailyQuota ?? null, monthly: left?.MonthlyQuota ?? null } });
    }
    const url = typeof body.url === "string" ? body.url.trim().slice(0, 500) : "";
    if (!sameHost(url, domain)) return failure(`Enter a full address on ${domain}.`, 400);
    if (action === "submit-sitemap") await bingCall("SubmitFeed", key, { body: { siteUrl, feedUrl: url } });
    else await bingCall("SubmitUrl", key, { body: { siteUrl, url } });
    await db.collection("audit_logs").insertOne({ ownerId: userId, organizationId: website.organizationId, websiteDomain: domain, action: `seo.bing.${action.replace("-", "_")}`, url, createdAt: new Date() });
    return ok({ submitted: true });
  } catch (error) {
    if (error instanceof BingError) return failure(error.message, error.status);
    console.error("bing request failed", action, error instanceof Error ? error.name : "unknown");
    return failure("The Bing connection is unavailable right now.", 502);
  }
}
