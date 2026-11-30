import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { guardSitePost, failure, noStore } from "@/lib/security/site-request";
import { ensureSeoIndexes } from "@/lib/seo/indexes";
import { MAX_KEYWORDS_PER_SITE, keywordKey, parseKeywords, parseNote, parseTags } from "@/lib/seo/keyword-lists";

type Context = { params: Promise<{ domain: string }> };
const COLLECTION = "seo_keyword_lists";

export async function GET(_request: Request, context: Context) {
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) return failure("Website not found.", 404);
  const rows = await db.collection(COLLECTION).find({ organizationId: website.organizationId, websiteDomain: domain }).sort({ createdAt: -1 }).limit(MAX_KEYWORDS_PER_SITE).toArray();
  return Response.json({ keywords: rows.map((row) => ({ key: row.keywordKey, keyword: row.keyword, tags: row.tags ?? [], note: row.note ?? "" })) }, { headers: noStore });
}

export async function POST(request: Request, context: Context) {
  const guard = await guardSitePost<{ action?: unknown; keywords?: unknown; key?: unknown; tags?: unknown; note?: unknown }>(request, context.params, { permission: "research.run", bucket: "keyword-lists", limit: 60 });
  if (guard.response) return guard.response;
  const { db, website, domain, body, userId } = guard;
  const scope = { organizationId: website.organizationId, websiteDomain: domain };
  const items = db.collection(COLLECTION);
  await ensureSeoIndexes(db);

  if (body.action === "add") {
    const keywords = parseKeywords(body.keywords);
    if (!keywords.length) return failure("Enter at least one keyword.", 400);
    if (await items.countDocuments(scope) + keywords.length > MAX_KEYWORDS_PER_SITE) return failure(`A website can save up to ${MAX_KEYWORDS_PER_SITE} keywords. Remove some first.`, 409);
    const tags = parseTags(body.tags), now = new Date();
    for (const keyword of keywords) await items.updateOne({ ...scope, keywordKey: keywordKey(keyword) }, { $setOnInsert: { keyword, note: "", createdBy: userId, createdAt: now }, $addToSet: { tags: { $each: tags } } }, { upsert: true });
    return Response.json({ saved: keywords.length }, { headers: noStore });
  }
  if (typeof body.key !== "string" || !body.key || body.key.length > 120) return failure("Choose a saved keyword.", 400);
  const filter = { ...scope, keywordKey: body.key };
  if (body.action === "update") {
    const result = await items.updateOne(filter, { $set: { tags: parseTags(body.tags), note: parseNote(body.note), updatedAt: new Date() } });
    return result.matchedCount ? Response.json({ updated: true }, { headers: noStore }) : failure("Keyword not found.", 404);
  }
  if (body.action === "delete") { await items.deleteOne(filter); return Response.json({ deleted: true }, { headers: noStore }); }
  return failure("Unknown action.", 400);
}
