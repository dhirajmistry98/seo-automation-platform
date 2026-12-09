import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { isSameOriginRequest, sameOriginError } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { AUTHORITY_INDEX_VERSION } from "@/lib/seo/authority-index";
import { loadAuthority } from "@/lib/seo/authority-data";
import { ensureSeoIndexes } from "@/lib/seo/indexes";

type Context = { params: Promise<{ domain: string }> };
const fail = (message: string, status: number, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ error: message, ...extra }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(_request: Request, context: Context) {
  const session = await auth();
  if (!session?.user?.id) return fail("Authentication required.", 401);
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) return fail("Website not found.", 404);
  const snapshots = await db.collection("seo_authority_scores")
    .find({ organizationId: website.organizationId, websiteDomain: domain })
    .sort({ calculatedAt: -1 }).limit(24)
    .project({ _id: 0, score: 1, confidence: 1, components: 1, inputs: 1, sourceDates: 1, version: 1, calculatedAt: 1 })
    .toArray();
  return NextResponse.json({ snapshots, methodology: AUTHORITY_INDEX_VERSION, disclaimer: "SEO Studio estimate based on connected data; it is not a Google metric." }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const session = await auth();
  if (!session?.user?.id) return fail("Authentication required.", 401);
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  await ensureSeoIndexes(db);
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "research.run");
  if (!website) return fail("Website not found.", 404);
  const limit = await consumeRateLimit(db, "authority-index", String(website.organizationId) + ":" + domain, 10, 24 * 60 * 60_000);
  if (!limit.allowed) return fail("Authority Index calculation limit reached. Try again later.", 429);

  const { result, sourceDates } = await loadAuthority(db, website, domain);
  if (result.score === null) return fail("Some data needed for the Authority Index is missing.", 409, { missing: result.missing });
  const calculatedAt = new Date();
  const snapshot = {
    ownerId: session.user.id,
    organizationId: website.organizationId,
    websiteDomain: domain,
    ...result,
    sourceDates,
    calculatedAt,
  };
  const insert = await db.collection("seo_authority_scores").insertOne(snapshot);
  await db.collection("audit_logs").insertOne({ ownerId: session.user.id, organizationId: website.organizationId, websiteDomain: domain, actorId: session.user.id, action: "seo.authority_index.calculated", score: result.score, confidence: result.confidence, version: result.version, createdAt: calculatedAt });
  return NextResponse.json({ snapshot: { id: String(insert.insertedId), score: result.score, confidence: result.confidence, components: result.components, inputs: result.inputs, sourceDates, version: result.version, calculatedAt } }, { headers: { "Cache-Control": "no-store" } });
}
