import { createHash } from "node:crypto";
import type { Db } from "mongodb";
import type { ClientSnapshot } from "./client-report";
export async function loadSharedReport(db: Db, token: string, now = new Date()): Promise<ClientSnapshot | null> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const report = await db.collection("seo_client_reports").findOne({ shareHash: createHash("sha256").update(token).digest("hex"), shareExpiresAt: { $gt: now }, shareRevokedAt: { $exists: false } });
  if (!report?.snapshot) return null;
  // Deletion or a move to another workspace invalidates any outstanding share.
  const site = await db.collection("websites").findOne({ organizationId: report.organizationId, domain: report.websiteDomain }, { projection: { _id: 1 } });
  return site ? report.snapshot as ClientSnapshot : null;
}
