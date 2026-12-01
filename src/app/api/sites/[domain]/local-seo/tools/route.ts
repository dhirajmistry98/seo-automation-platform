import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { guardSitePost, failure, noStore } from "@/lib/security/site-request";
import { safeGet } from "@/lib/seo/crawler";
import { checkPage } from "@/lib/seo/local-check";
import { MAX_LISTINGS, cleanText, localPhrases } from "@/lib/seo/local-tools";
import { googleSuggest } from "@/lib/integrations/free-research";
import { draftReviewReply } from "@/lib/ai/review-reply";

export const maxDuration = 60;
type Context = { params: Promise<{ domain: string }> };
const COLLECTION = "seo_local_listings";

export async function GET(_request: Request, context: Context) {
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) return failure("Website not found.", 404);
  const rows = await db.collection(COLLECTION).find({ organizationId: website.organizationId, websiteDomain: domain }).sort({ checkedAt: -1 }).limit(MAX_LISTINGS).toArray();
  return Response.json({ listings: rows.map((row) => ({ url: row.url, status: row.status, visible: row.visible ?? null, checkedAt: row.checkedAt })) }, { headers: noStore });
}

export async function POST(request: Request, context: Context) {
  const guard = await guardSitePost<Record<string, unknown>>(request, context.params, { permission: "research.run", bucket: "local-tools", limit: 30 });
  if (guard.response) return guard.response;
  const { db, website, domain, body } = guard;
  const scope = { organizationId: website.organizationId, websiteDomain: domain };

  if (body.action === "listing-check" || body.action === "listing-remove") {
    const address = typeof body.url === "string" ? body.url.trim().slice(0, 500) : "";
    if (!URL.canParse(address) || !/^https?:$/.test(new URL(address).protocol)) return failure("Enter the full address of the listing page, starting with https://", 400);
    const url = new URL(address).href;
    const items = db.collection(COLLECTION);
    if (body.action === "listing-remove") { await items.deleteOne({ ...scope, url }); return Response.json({ removed: true }, { headers: noStore }); }
    if (!website.verifiedAt) return failure("Verify ownership of this website first.", 403);
    const nap = website.businessNap;
    if (!nap?.name || !nap?.address || !nap?.phone) return failure("Run the Business check first, so your name, address and phone are saved.", 409);
    if (await items.countDocuments(scope) >= MAX_LISTINGS && !(await items.findOne({ ...scope, url }))) return failure(`You can track up to ${MAX_LISTINGS} listings. Remove one first.`, 409);
    let status: "checked" | "unreachable" = "unreachable";
    let visible: { name: boolean; address: boolean; phone: boolean } | null = null;
    try {
      const page = await safeGet(url);
      if (page.response.ok && /text\/html|application\/xhtml\+xml/i.test(page.response.headers.get("content-type") ?? "")) { status = "checked"; visible = checkPage(page.body, nap).visible; }
    } catch { /* reported as unreachable */ }
    const listing = { url, status, visible, checkedAt: new Date() };
    await items.updateOne({ ...scope, url }, { $set: listing }, { upsert: true });
    return Response.json({ listing }, { headers: noStore });
  }

  if (body.action === "keywords") {
    const phrases = localPhrases(body.services, body.places);
    if (!phrases.length) return failure("Enter at least one service.", 400);
    const country = typeof website.rankTrackingCountryCode === "string" && /^[A-Z]{2}$/i.test(website.rankTrackingCountryCode) ? website.rankTrackingCountryCode : "IN";
    const language = typeof website.rankTrackingLanguageCode === "string" ? website.rankTrackingLanguageCode : "en";
    const groups = await Promise.all(phrases.map(async (phrase) => ({ phrase, suggestions: (await googleSuggest(phrase, language, country)).filter((item) => item.toLowerCase() !== phrase).slice(0, 8) })));
    return Response.json({ groups, country }, { headers: noStore });
  }

  if (body.action === "reply") {
    const review = cleanText(body.review, 2000), rating = Number(body.rating);
    if (review.length < 3 || !Number.isInteger(rating) || rating < 1 || rating > 5) return failure("Paste the review and choose its star rating.", 400);
    const business = cleanText(website.businessNap?.name ?? website.name, 120) || domain;
    try {
      const reply = await draftReviewReply(business, review, rating);
      return reply ? Response.json({ reply }, { headers: noStore }) : failure("Gemini could not write a reply right now. Please try again shortly.", 502);
    } catch (error) {
      return error instanceof Error && error.message === "not-configured" ? failure("Gemini is not configured yet.", 503) : failure("The reply tool is unavailable right now.", 502);
    }
  }
  return failure("Unknown action.", 400);
}
