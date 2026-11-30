import { createHash } from "node:crypto";
import { ObjectId } from "mongodb";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { normalizeResearchDomain } from "@/lib/integrations/research-utils";
import { isSameOriginRequest, readJsonLimited, sameOriginError } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { IMPORT_KINDS, ImportError, parseResearchImport, type ImportKind } from "@/lib/seo/research-import";
import { ensureSeoIndexes } from "@/lib/seo/indexes";

type Context = { params: Promise<{ domain: string }> };
const headers = { "Cache-Control": "no-store" };
const error = (error: string, status = 400) => Response.json({ error }, { status, headers });
async function access(context: Context, permission: "reports.read" | "research.run") {
  const session = await auth();
  if (!session?.user?.id) return { response: error("Authentication required.", 401) };
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, permission);
  if (!website) return { response: error("Website not found.", 404) };
  return { db, website, userId: session.user.id, scope: { organizationId: website.organizationId, websiteDomain: domain } };
}
const publicReport = (row: Record<string, unknown>) => ({ id: String(row._id), kind: row.kind, targetDomain: row.targetDomain, provider: row.provider, countryCode: row.countryCode, device: row.device, observedDate: row.observedDate, fetchedAt: row.fetchedAt, rowCount: row.rowCount, ...(Array.isArray(row.result) ? { result: row.result } : {}) });

export async function GET(request: Request, context: Context) {
  const found = await access(context, "reports.read"); if (found.response) return found.response;
  const id = new URL(request.url).searchParams.get("id");
  if (id && !/^[a-f\d]{24}$/i.test(id)) return error("Invalid import ID.");
  if (id) {
    const report = await found.db.collection("seo_research_reports").findOne({ ...found.scope, kind: { $in: IMPORT_KINDS }, _id: new ObjectId(id) });
    return report ? Response.json({ report: publicReport(report) }, { headers }) : error("Import not found.", 404);
  }
  const rows = await found.db.collection("seo_research_reports").find({ ...found.scope, kind: { $in: IMPORT_KINDS } }, { projection: { result: 0 } }).sort({ observedDate: -1, fetchedAt: -1 }).limit(50).toArray();
  return Response.json({ history: rows.map(publicReport) }, { headers });
}

export async function POST(request: Request, context: Context) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const found = await access(context, "research.run"); if (found.response) return found.response;
  const { db, scope, userId } = found;
  const rate = await consumeRateLimit(db, "research-import", `${String(scope.organizationId)}:${scope.websiteDomain}`, 20, 60 * 60_000);
  if (!rate.allowed) return error("Import limit reached. Please try again in an hour.", 429);
  const parsed = await readJsonLimited<Record<string, unknown>>(request, 1_100_000);
  if (!parsed.ok) return error("Invalid or oversized import request.", parsed.status);
  const body = parsed.value;
  if (!body || typeof body !== "object" || Array.isArray(body)) return error("Invalid import request.");
  if (body.action === "delete") {
    if (typeof body.id !== "string" || !/^[a-f\d]{24}$/i.test(body.id)) return error("Invalid import ID.");
    await db.collection("seo_research_reports").deleteOne({ ...scope, kind: { $in: IMPORT_KINDS }, _id: new ObjectId(body.id) });
    return Response.json({ deleted: true }, { headers });
  }
  const kind = body.kind as ImportKind;
  if (!IMPORT_KINDS.includes(kind) || typeof body.csv !== "string") return error("Choose a supported import type and CSV file.");
  const targetDomain = normalizeResearchDomain(body.targetDomain);
  if (!targetDomain) return error("Enter a valid target domain, without a path.");
  const provider = typeof body.provider === "string" ? body.provider.trim() : "";
  if (!provider || provider.length > 80 || /[\r\n\x00-\x1f]/.test(provider)) return error("Enter the data source name, up to 80 characters.");
  const countryCode = typeof body.countryCode === "string" ? body.countryCode.toUpperCase() : "";
  if (!/^(?:[A-Z]{2}|WORLD)$/.test(countryCode)) return error("Choose a country or Worldwide.");
  const device = body.device;
  if (!["desktop", "mobile", "all"].includes(String(device))) return error("Choose the device used in the export.");
  const observedDate = typeof body.observedDate === "string" ? body.observedDate : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(observedDate) || !Number.isFinite(Date.parse(observedDate)) || new Date(observedDate).toISOString().slice(0, 10) !== observedDate || observedDate > new Date(Date.now() + 14 * 60 * 60_000).toISOString().slice(0, 10)) return error("Enter a valid observation date, today or earlier.");
  try {
    const result = parseResearchImport(kind, body.csv, targetDomain);
    if (kind === "import_overview" && result.some((r) => String(r.date) > observedDate)) return error("Trend dates cannot be later than the export observation date.");
    const fingerprint = createHash("sha256").update(JSON.stringify({ kind, targetDomain, provider: provider.toLowerCase(), countryCode, device, observedDate, result })).digest("hex");
    await ensureSeoIndexes(db);
    const collection = db.collection("seo_research_reports");
    const existing = await collection.findOne({ ...scope, fingerprint });
    if (existing) return Response.json({ report: publicReport(existing), duplicate: true }, { headers });
    const report = { _id: new ObjectId(), ...scope, ownerId: userId, createdBy: userId, kind, targetDomain, query: targetDomain, provider, countryCode, device, observedDate, fetchedAt: new Date(), source: "upload", rowCount: result.length, fingerprint, result };
    try { await collection.insertOne(report); }
    catch (e) { if (typeof e !== "object" || !e || !("code" in e) || e.code !== 11000) throw e;
      const duplicate = await collection.findOne({ ...scope, fingerprint });
      if (!duplicate) throw e;
      return Response.json({ report: publicReport(duplicate), duplicate: true }, { headers });
    }
    return Response.json({ report: publicReport(report), duplicate: false }, { status: 201, headers });
  } catch (e) { return error(e instanceof ImportError ? e.message : "Could not save this import. Please try again.", e instanceof ImportError ? 400 : 500); }
}
