import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { guardSitePost, failure, noStore } from "@/lib/security/site-request";
import { parseCruxHistory, type CruxRecord } from "@/lib/integrations/crux";
import { ensureSeoIndexes } from "@/lib/seo/indexes";

type Context = { params: Promise<{ domain: string }> };

export async function GET(request: Request, context: Context) {
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) return failure("Website not found.", 404);
  await ensureSeoIndexes(db);
  const requested = new URL(request.url).searchParams.get("formFactor");
  const formFactor = requested === "PHONE" || requested === "DESKTOP" ? requested : "";
  const saved = await db.collection("seo_field_data_reports").findOne(
    { organizationId: website.organizationId, websiteDomain: domain, ...(formFactor ? { formFactor } : {}) },
    { sort: { generatedAt: -1 }, projection: { result: 1, _id: 0 } },
  );
  return Response.json({ result: saved?.result ?? null }, { headers: noStore });
}

export async function POST(request: Request, context: Context) {
  const guard = await guardSitePost<{ formFactor?: unknown }>(request, context.params, { permission: "reports.read", bucket: "field-data", limit: 20 });
  if (guard.response) return guard.response;
  const { db, website, domain, body } = guard;
  await ensureSeoIndexes(db);
  const key = process.env.GOOGLE_PAGESPEED_API_KEY;
  if (!key) return failure("Field data needs the Google API key used for PageSpeed.", 503);
  const formFactor = body.formFactor === "DESKTOP" ? "DESKTOP" : "PHONE";
  let origin: string;
  try { origin = new URL(typeof website.url === "string" ? website.url : `https://${domain}`).origin; } catch { origin = `https://${domain}`; }
  let response: Response;
  try {
    response = await fetch("https://chromeuxreport.googleapis.com/v1/records:queryHistoryRecord", { method: "POST", cache: "no-store", signal: AbortSignal.timeout(15_000), headers: { "content-type": "application/json", "x-goog-api-key": key }, body: JSON.stringify({ origin, formFactor }) });
  } catch { return failure("The Chrome UX Report did not respond. Try again shortly.", 502); }
  if (response.status === 404) {
    return save({ origin, formFactor, metrics: [], message: "Google has no field data for this site yet. It needs enough real Chrome visitors." });
  }
  if (response.status === 403) return failure("Google refused the request. Enable the “Chrome UX Report API” for your Google API key.", 502);
  if (!response.ok) return failure(`The Chrome UX Report returned an error (${response.status}).`, 502);
  return save({ origin, formFactor, metrics: parseCruxHistory((await response.json().catch(() => ({}))) as CruxRecord) });

  async function save(result: { origin: string; formFactor: string; message?: string; metrics: ReturnType<typeof parseCruxHistory> }) {
    const generatedAt = new Date();
    await db.collection("seo_field_data_reports").updateOne(
      { organizationId: website.organizationId, websiteDomain: domain, formFactor },
      { $set: { organizationId: website.organizationId, websiteDomain: domain, formFactor, result: { ...result, generatedAt: generatedAt.toISOString() }, generatedAt } },
      { upsert: true },
    );
    return Response.json({ ...result, generatedAt: generatedAt.toISOString() }, { headers: noStore });
  }
}
