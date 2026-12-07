import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { guardSitePost, failure, noStore } from "@/lib/security/site-request";
import { fetchPageVitals, vitalsSummary } from "@/lib/integrations/crux-pages";

/** Core Web Vitals for every page of the latest audit, from real Chrome visitors (CrUX). */
export const maxDuration = 60;
const MAX_PAGES = 50;
type Context = { params: Promise<{ domain: string }> };

export async function GET(request: Request, context: Context) {
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) return failure("Website not found.", 404);
  const formFactor = new URL(request.url).searchParams.get("formFactor") === "DESKTOP" ? "DESKTOP" : "PHONE";
  const saved = await db.collection("seo_page_vitals").findOne({ organizationId: website.organizationId, websiteDomain: domain, formFactor }, { projection: { result: 1, _id: 0 } });
  return Response.json({ result: saved?.result ?? null }, { headers: noStore });
}

export async function POST(request: Request, context: Context) {
  const guard = await guardSitePost<{ formFactor?: unknown }>(request, context.params, { permission: "reports.read", bucket: "page-vitals", limit: 10 });
  if (guard.response) return guard.response;
  const { db, website, domain, body } = guard;
  const key = process.env.GOOGLE_PAGESPEED_API_KEY;
  if (!key) return failure("Field data needs the Google API key used for PageSpeed.", 503);
  const auditId = website.lastAudit?.auditId;
  if (!auditId) return failure("Run a site audit first, so we know which pages to check.", 409);
  const formFactor = body.formFactor === "DESKTOP" ? "DESKTOP" : "PHONE";
  // Pages that answered 200 and allow indexing in the latest audit. Others have no visitors to measure.
  const rows = await db.collection("seo_pages").find(
    { organizationId: website.organizationId, websiteDomain: domain, auditId, status: 200, robots: { $not: /noindex/i } },
    { projection: { finalUrl: 1 } },
  ).limit(MAX_PAGES).toArray();
  const urls = [...new Set(rows.map((row) => String(row.finalUrl)))];
  let pages;
  try { pages = await fetchPageVitals(urls, key, formFactor); }
  catch (error) { return failure(error instanceof Error ? error.message : "The Chrome UX Report did not respond. Try again shortly.", 502); }
  const generatedAt = new Date();
  const result = { formFactor, auditId, pages, summary: vitalsSummary(pages), generatedAt: generatedAt.toISOString() };
  await db.collection("seo_page_vitals").updateOne(
    { organizationId: website.organizationId, websiteDomain: domain, formFactor },
    { $set: { organizationId: website.organizationId, websiteDomain: domain, formFactor, result, generatedAt } },
    { upsert: true },
  );
  return Response.json(result, { headers: noStore });
}
