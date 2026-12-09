import { ObjectId } from "mongodb";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { guardSitePost, failure, noStore } from "@/lib/security/site-request";
import { GRID_SIZES, MapsError, SPACINGS_KM, checkGrid, searchPlaces, summarize } from "@/lib/seo/maps-rank";

export const maxDuration = 60;
type Context = { params: Promise<{ domain: string }> };
type Body = { action?: unknown; query?: unknown; keyword?: unknown; placeId?: unknown; name?: unknown; website?: unknown; lat?: unknown; lng?: unknown; size?: unknown; spacingKm?: unknown };
const DAILY_CHECKS = 10;
const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const inRange = (value: unknown, min: number, max: number): value is number => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

export async function GET(_request: Request, context: Context) {
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, decodeURIComponent((await context.params).domain).toLowerCase(), "audit.run");
  if (!website) return failure("Website not found.", 404);
  const rows = await db.collection("maps_rank_checks").find({ websiteId: website._id }).sort({ createdAt: -1 }).limit(20).toArray();
  return Response.json({ configured: Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim()), checks: rows.map((row) => ({ id: String(row._id), keyword: row.keyword, business: row.business, size: row.size, spacingKm: row.spacingKm, cells: row.cells, summary: row.summary, createdAt: row.createdAt })) }, { headers: noStore });
}

export async function POST(request: Request, context: Context) {
  const guard = await guardSitePost<Body>(request, context.params, { permission: "audit.run", bucket: "maps-rank", limit: 12 });
  if (guard.response) return guard.response;
  const { db, website, body } = guard;
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) return failure("Google Maps is not configured on this server.", 503);
  try {
    if (body.action === "find") {
      const query = clean(body.query, 160);
      if (query.length < 3) return failure("Enter your business name and city.", 400);
      const places = await searchPlaces(apiKey, query);
      return Response.json({ places: places.slice(0, 5) }, { headers: noStore });
    }
    if (body.action !== "check") return failure("Invalid request.", 400);
    const keyword = clean(body.keyword, 120);
    const placeId = clean(body.placeId, 200);
    const size = Number(body.size);
    const spacingKm = Number(body.spacingKm);
    if (keyword.length < 2 || !placeId || !inRange(body.lat, -85, 85) || !inRange(body.lng, -180, 180)) return failure("Choose a business and enter a search phrase.", 400);
    if (!(GRID_SIZES as readonly number[]).includes(size) || !(SPACINGS_KM as readonly number[]).includes(spacingKm)) return failure("Choose a supported grid size and spacing.", 400);
    const recent = await db.collection("maps_rank_checks").countDocuments({ websiteId: website._id, createdAt: { $gte: new Date(Date.now() - 24 * 3_600_000) } });
    if (recent >= DAILY_CHECKS) return failure(`Daily limit reached (${DAILY_CHECKS} grid checks per website). Try again tomorrow.`, 429);
    const business = { placeId, name: clean(body.name, 160), website: clean(body.website, 300), lat: body.lat, lng: body.lng };
    const cells = await checkGrid(apiKey, keyword, { placeId, website: business.website, name: business.name }, { lat: body.lat, lng: body.lng }, size, spacingKm);
    const summary = summarize(cells);
    const createdAt = new Date();
    const saved = await db.collection("maps_rank_checks").insertOne({ _id: new ObjectId(), websiteId: website._id, organizationId: website.organizationId, keyword, business, size, spacingKm, cells, summary, createdAt });
    return Response.json({ id: String(saved.insertedId), keyword, business, size, spacingKm, cells, summary, createdAt }, { headers: noStore });
  } catch (error) {
    return failure(error instanceof MapsError ? error.message : "Google Maps check failed. Try again later.", 502);
  }
}
