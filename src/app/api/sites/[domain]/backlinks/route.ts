import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { isSameOriginRequest, sameOriginError } from "@/lib/security/request";
import { guardSitePost, failure, noStore } from "@/lib/security/site-request";
import { BATCH_SIZE, MAX_STORED_LINKS, checkBacklink, parseLinkList } from "@/lib/seo/backlinks";
import { safeGet } from "@/lib/seo/crawler";
import { ensureSeoIndexes } from "@/lib/seo/indexes";

export const maxDuration = 60;
type Context = { params: Promise<{ domain: string }> };

async function access(context: Context, permission: "reports.read" | "audit.run") {
  const session = await auth();
  if (!session?.user?.id) return { response: failure("Authentication required.", 401) };
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, permission);
  if (!website) return { response: failure("Website not found.", 404) };
  return { db, scope: { organizationId: website.organizationId, websiteDomain: domain } };
}

export async function GET(_request: Request, context: Context) {
  const found = await access(context, "reports.read");
  if (found.response) return found.response;
  const links = await found.db.collection("seo_backlinks").find(found.scope, { projection: { _id: 0, organizationId: 0, websiteDomain: 0, ownerId: 0 } }).sort({ checkedAt: -1 }).limit(MAX_STORED_LINKS).toArray();
  return Response.json({ links }, { headers: noStore });
}

export async function POST(request: Request, context: Context) {
  const guard = await guardSitePost<{ urls?: unknown }>(request, context.params, { permission: "audit.run", bucket: "backlinks", limit: 30 });
  if (guard.response) return guard.response;
  const { db, domain, website, userId, body } = guard;
  if (!website.verifiedAt) return failure("Verify ownership of this website first.", 403);
  const input = Array.isArray(body.urls) ? body.urls.filter((item): item is string => typeof item === "string") : [];
  const { links } = parseLinkList(input.join("\n"), domain, BATCH_SIZE);
  if (!links.length) return failure("Add at least one page on another website that links to you.", 400);
  const scope = { organizationId: website.organizationId, websiteDomain: domain };
  const collection = db.collection("seo_backlinks");
  const [stored, known] = await Promise.all([collection.countDocuments(scope), collection.countDocuments({ ...scope, sourceUrl: { $in: links } })]);
  if (stored + links.length - known > MAX_STORED_LINKS) return failure(`This website has reached ${MAX_STORED_LINKS} saved links. Clear the list to add more.`, 409);
  await ensureSeoIndexes(db);
  const checkedAt = new Date();
  const results = await Promise.all(links.map(async (url) => ({ ...(await checkBacklink(url, domain, safeGet)), checkedAt })));
  await Promise.all(results.map((link) => collection.updateOne({ ...scope, sourceUrl: link.sourceUrl }, { $set: { ...link, ownerId: userId } }, { upsert: true })));
  return Response.json({ links: results }, { headers: noStore });
}

export async function DELETE(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const found = await access(context, "audit.run");
  if (found.response) return found.response;
  await found.db.collection("seo_backlinks").deleteMany(found.scope);
  return Response.json({ cleared: true }, { headers: noStore });
}
