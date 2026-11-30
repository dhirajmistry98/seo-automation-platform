import { createHash, randomBytes } from "node:crypto";
import { ObjectId } from "mongodb";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { guardSitePost, failure, noStore } from "@/lib/security/site-request";
import { loadClientSnapshot } from "@/lib/seo/client-report";
import { ensureSeoIndexes } from "@/lib/seo/indexes";
import { DEFAULT_REPORT_SETTINGS, nextReportAt, parseReportSettings } from "@/lib/seo/report-settings";
import { emailDeliveryConfigured } from "@/lib/email";
type Context = { params: Promise<{ domain: string }> };

export async function GET(_request: Request, context: Context) {
  const session = await auth(); if (!session?.user?.id) return failure("Authentication required.", 401);
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) return failure("Website not found.", 404);
  const reports = await db.collection("seo_client_reports").find({ organizationId: website.organizationId, websiteDomain: domain }, { projection: { _id: 1, createdAt: 1, source: 1, shareExpiresAt: 1, shareRevokedAt: 1, emailStatus: 1 } }).sort({ createdAt: -1 }).limit(30).toArray();
  const saved = website.reportSettings || DEFAULT_REPORT_SETTINGS;
  return Response.json({ reports: reports.map((r) => ({ id: String(r._id), createdAt: r.createdAt, source: r.source, sharedUntil: !r.shareRevokedAt && r.shareExpiresAt > new Date() ? r.shareExpiresAt : null, emailStatus: r.emailStatus })), settings: { brand: saved.brand, frequency: saved.frequency, email: saved.email, alerts: saved.alerts, rankDrop: saved.rankDrop, healthDrop: saved.healthDrop }, nextReportAt: website.nextClientReportAt || null, lastStatus: website.lastClientReportStatus || null, emailConfigured: emailDeliveryConfigured() }, { headers: noStore });
}
export async function POST(request: Request, context: Context) {
  const guard = await guardSitePost<Record<string, unknown>>(request, context.params, { permission: "websites.manage", bucket: "client-reports", limit: 20 });
  if (guard.response) return guard.response;
  const { db, website, domain, userId, body } = guard;
  const scope = { organizationId: website.organizationId, websiteDomain: domain };
  await ensureSeoIndexes(db);
  if (body.action === "settings") {
    const settings = parseReportSettings(body); if (!settings) return failure("Use a brand name up to 100 characters and alert thresholds from 1 to 100.", 400);
    if (settings.email && !emailDeliveryConfigured()) return failure("Configure email delivery before enabling scheduled email.", 409);
    const now = new Date(); const next = nextReportAt(settings.frequency, now);
    await db.collection("websites").updateOne({ _id: website._id, organizationId: website.organizationId }, { $set: { reportSettings: { ...settings, updatedBy: userId, updatedAt: now }, nextClientReportAt: next, nextClientAlertAt: settings.alerts ? now : null }, $unset: { clientReportLease: "", clientReportLeaseUntil: "" } });
    return Response.json({ settings, nextReportAt: next }, { headers: noStore });
  }
  if (body.action === "create") {
    const snapshot = await loadClientSnapshot(db, website);
    const saved = await db.collection("seo_client_reports").insertOne({ ...scope, ownerId: userId, createdBy: userId, createdAt: new Date(), source: "manual", snapshot });
    return Response.json({ id: String(saved.insertedId) }, { status: 201, headers: noStore });
  }
  if (!["share", "revoke", "delete"].includes(String(body.action)) || typeof body.id !== "string" || !/^[a-f\d]{24}$/i.test(body.id)) return failure("Choose a saved report and a valid action.", 400);
  const filter = { ...scope, _id: new ObjectId(body.id) };
  if (body.action === "delete") { await db.collection("seo_client_reports").deleteOne(filter); return Response.json({ deleted: true }, { headers: noStore }); }
  if (body.action === "revoke") { await db.collection("seo_client_reports").updateOne(filter, { $set: { shareRevokedAt: new Date() }, $unset: { shareHash: "" } }); return Response.json({ revoked: true }, { headers: noStore }); }
  const days = body.days === 7 || body.days === 30 ? body.days : null;
  if (!days) return failure("Choose a link lifetime of 7 or 30 days.", 400);
  const token = randomBytes(32).toString("base64url"); const expiresAt = new Date(Date.now() + days * 86400000);
  const result = await db.collection("seo_client_reports").updateOne(filter, { $set: { shareHash: createHash("sha256").update(token).digest("hex"), shareExpiresAt: expiresAt }, $unset: { shareRevokedAt: "" } });
  if (!result.matchedCount) return failure("Report not found.", 404);
  return Response.json({ path: `/reports/${token}`, expiresAt }, { headers: noStore });
}
