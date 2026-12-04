import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { ensureGoogleIntegrationIndexes, getGoogleAccessToken, googlePayloadError } from "@/lib/integrations/google";
import { isSameOriginRequest, readJsonLimited, sameOriginError } from "@/lib/security/request";

type Context = { params: Promise<{ domain: string }> };
export const maxDuration = 60;
async function getSite(context: Context) {
  const session = await auth();
  if (!session?.user?.id) return { error: NextResponse.json({ error: "Authentication required." }, { status: 401 }) };
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) return { error: NextResponse.json({ error: "Website not found." }, { status: 404 }) };
  return { session, domain, db, website };
}

export async function GET(request: Request, context: Context) {
  const site = await getSite(context); if ("error" in site) return site.error;
  const params = new URL(request.url).searchParams;
  if (params.get("savedReviews") === "1") {
    const latestReport = await site.db.collection("google_business_profile_review_reports").findOne(
      { organizationId: site.website.organizationId, websiteDomain: site.domain },
      { sort: { generatedAt: -1 }, projection: { locationName: 1, averageRating: 1, totalReviewCount: 1, nextPageToken: 1, generatedAt: 1, _id: 0 } },
    );
    const reviews = latestReport?.locationName
      ? await site.db.collection("google_business_profile_reviews").find(
        { organizationId: site.website.organizationId, websiteDomain: site.domain, locationName: latestReport.locationName },
        { projection: { _id: 0, name: 1, "reviewer.displayName": 1, "reviewer.isAnonymous": 1, starRating: 1, comment: 1, createTime: 1, updateTime: 1, "reviewReply.comment": 1, "reviewReply.updateTime": 1 } },
      ).sort({ createTime: -1 }).limit(5000).toArray()
      : [];
    return NextResponse.json({ latestReport, reviews }, { headers: { "Cache-Control": "no-store" } });
  }
  if (params.get("savedReport") === "1") {
    const latestReport = await site.db.collection("google_business_profile_reports").findOne(
      { organizationId: site.website.organizationId, websiteDomain: site.domain },
      { sort: { generatedAt: -1 }, projection: { locationName: 1, startDate: 1, endDate: 1, report: 1, generatedAt: 1, _id: 0 } },
    );
    return NextResponse.json({ latestReport }, { headers: { "Cache-Control": "no-store" } });
  }
  try {
    const accessToken = await getGoogleAccessToken(site.db, site.website.organizationId, site.domain, "business_profile");
    const account = params.get("account");
    const endpoint = account && /^accounts\/\d{1,30}$/.test(account)
      ? `https://mybusinessbusinessinformation.googleapis.com/v1/${account}/locations?readMask=name,title,storefrontAddress,websiteUri,primaryCategory&pageSize=100`
      : "https://mybusinessaccountmanagement.googleapis.com/v1/accounts";
    const response = await fetch(endpoint, { redirect: "manual", headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
    const data = await response.json() as Record<string, unknown>;
    if (!response.ok) return NextResponse.json({ error: googlePayloadError(data, "Business Profile data could not be listed.") }, { status: 502 });
    return NextResponse.json({ ...data, kind: account ? "locations" : "accounts" }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Business Profile is unavailable." }, { status: 503 }); }
}

export async function POST(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const site = await getSite(context); if ("error" in site) return site.error;
  const parsed = await readJsonLimited<{ locationName?: unknown; reviewLocation?: unknown; pageToken?: unknown }>(request, 6_144);
  if (!parsed.ok) return NextResponse.json({ error: parsed.status === 413 ? "Request body is too large." : "Invalid JSON request body." }, { status: parsed.status });
  const body = parsed.value;
  const reviewLocation = typeof body.reviewLocation === "string" ? body.reviewLocation : "";
  if (reviewLocation) {
    if (!/^accounts\/\d{1,30}\/locations\/\d{1,30}$/.test(reviewLocation)) return NextResponse.json({ error: "Choose a valid Business Profile location." }, { status: 400 });
    try {
      await ensureGoogleIntegrationIndexes(site.db);
      const accessToken = await getGoogleAccessToken(site.db, site.website.organizationId, site.domain, "business_profile");
      const endpoint = new URL(`https://mybusiness.googleapis.com/v4/${reviewLocation}/reviews`);
      endpoint.searchParams.set("pageSize", "50");
      endpoint.searchParams.set("orderBy", "updateTime desc");
      if (typeof body.pageToken === "string" && body.pageToken.length <= 4096) endpoint.searchParams.set("pageToken", body.pageToken);
      const response = await fetch(endpoint, { redirect: "manual", headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(15_000) });
      const payload = await response.json() as Record<string, unknown>;
      if (!response.ok) return NextResponse.json({ error: googlePayloadError(payload, "Business Profile reviews could not be loaded.") }, { status: 502 });
      const reviews = Array.isArray(payload.reviews) ? payload.reviews
        .filter((item): item is Record<string, unknown> => !!item && typeof item === "object" && typeof item.name === "string")
        .map((item) => {
          const reviewer = item.reviewer && typeof item.reviewer === "object" ? item.reviewer as Record<string, unknown> : {};
          const reply = item.reviewReply && typeof item.reviewReply === "object" ? item.reviewReply as Record<string, unknown> : {};
          return {
            name: String(item.name),
            ...(typeof item.starRating === "string" ? { starRating: item.starRating } : {}),
            ...(typeof item.comment === "string" ? { comment: item.comment } : {}),
            ...(typeof item.createTime === "string" ? { createTime: item.createTime } : {}),
            ...(typeof item.updateTime === "string" ? { updateTime: item.updateTime } : {}),
            ...(typeof reviewer.displayName === "string" || typeof reviewer.isAnonymous === "boolean" ? { reviewer: { ...(typeof reviewer.displayName === "string" ? { displayName: reviewer.displayName } : {}), ...(typeof reviewer.isAnonymous === "boolean" ? { isAnonymous: reviewer.isAnonymous } : {}) } } : {}),
            ...(typeof reply.comment === "string" || typeof reply.updateTime === "string" ? { reviewReply: { ...(typeof reply.comment === "string" ? { comment: reply.comment } : {}), ...(typeof reply.updateTime === "string" ? { updateTime: reply.updateTime } : {}) } } : {}),
          };
        }) : [];
      const scope = { organizationId: site.website.organizationId, websiteDomain: site.domain, locationName: reviewLocation };
      if (reviews.length) await Promise.all(reviews.map((review) => site.db.collection("google_business_profile_reviews").updateOne(
        { ...scope, name: review.name },
        { $set: { ...review, ...scope, syncedAt: new Date() } },
        { upsert: true },
      )));
      const report = {
        ...scope,
        averageRating: typeof payload.averageRating === "number" ? payload.averageRating : null,
        totalReviewCount: typeof payload.totalReviewCount === "number" ? payload.totalReviewCount : 0,
        nextPageToken: typeof payload.nextPageToken === "string" ? payload.nextPageToken : null,
        generatedAt: new Date(),
        source: "Google Business Profile Reviews API",
      };
      await site.db.collection("google_business_profile_review_reports").updateOne(
        { organizationId: site.website.organizationId, websiteDomain: site.domain, locationName: reviewLocation },
        { $set: report },
        { upsert: true },
      );
      return NextResponse.json({ ...report, reviews }, { headers: { "Cache-Control": "no-store" } });
    } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Business Profile reviews are unavailable." }, { status: 503 }); }
  }
  const locationName = typeof body.locationName === "string" ? body.locationName : "";
  if (!/^locations\/\d{1,30}$/.test(locationName)) return NextResponse.json({ error: "Choose a valid Business Profile location." }, { status: 400 });
  const end = new Date(Date.now() - 2 * 86400_000); const start = new Date(end.getTime() - 27 * 86400_000);
  const dateParts = (date: Date) => ({ year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() });
  const endpoint = new URL(`https://businessprofileperformance.googleapis.com/v1/${locationName}:fetchMultiDailyMetricsTimeSeries`);
  for (const metric of ["BUSINESS_IMPRESSIONS_DESKTOP_MAPS", "BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", "BUSINESS_IMPRESSIONS_MOBILE_MAPS", "BUSINESS_IMPRESSIONS_MOBILE_SEARCH", "WEBSITE_CLICKS", "CALL_CLICKS", "BUSINESS_DIRECTION_REQUESTS"]) endpoint.searchParams.append("dailyMetrics", metric);
  const startDate = dateParts(start); const endDate = dateParts(end);
  for (const [key, value] of Object.entries(startDate)) endpoint.searchParams.set(`dailyRange.start_date.${key}`, String(value));
  for (const [key, value] of Object.entries(endDate)) endpoint.searchParams.set(`dailyRange.end_date.${key}`, String(value));
  try {
    const accessToken = await getGoogleAccessToken(site.db, site.website.organizationId, site.domain, "business_profile");
    const response = await fetch(endpoint, { redirect: "manual", headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
    const report = await response.json() as Record<string, unknown>;
    if (!response.ok) return NextResponse.json({ error: googlePayloadError(report, "Business Profile performance report failed.") }, { status: 502 });
    const saved = { ownerId: site.session.user.id, userId: site.session.user.id, createdBy: site.session.user.id, organizationId: site.website.organizationId, websiteDomain: site.domain, locationName, startDate, endDate, report, source: "Google Business Profile Performance API", generatedAt: new Date() };
    await site.db.collection("google_business_profile_reports").insertOne(saved);
    return NextResponse.json({ ...saved, organizationId: undefined }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Business Profile is unavailable." }, { status: 503 }); }
}
