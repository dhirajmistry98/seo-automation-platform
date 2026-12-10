import { randomUUID } from "node:crypto";
import type { Db, Document, WithId } from "mongodb";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { seoCrawlPageLimit } from "@/lib/seo/crawler";

export const ACTIVE_CRAWL_STATUSES = ["queued", "running", "saving", "retrying", "cancel_requested"];

/** A job nobody is working on: queued/retrying and due, or running/saving with an expired lease (its worker was stopped). */
export function needsWorker(job: Record<string, unknown>, now = Date.now()) {
  const due = (value: unknown) => !(value instanceof Date) || value.getTime() <= now;
  if (job.status === "queued" || job.status === "retrying") return due(job.nextAttemptAt) && due(job.leaseUntil);
  if (job.status === "running" || job.status === "saving") return job.leaseUntil instanceof Date && job.leaseUntil.getTime() <= now;
  return false;
}

export type QueuedCrawl =
  | { ok: true; created: boolean; jobId: string; auditId: string; status: string; progress: unknown; needsWorker: boolean }
  | { ok: false; status: number; error: string; retryAfterSeconds?: number };

/**
 * Queues a site crawl, or returns the crawl already running for this website.
 * The caller must have checked audit.run access and that the website is verified and active,
 * and should start the worker (processNextCrawlJob) when needsWorker is true.
 */
export async function queueCrawl(db: Db, site: WithId<Document>, userId: string, domain: string): Promise<QueuedCrawl> {
  const jobs = db.collection("seo_crawl_jobs");
  const active = await jobs.findOne({ websiteDomain: domain, organizationId: site.organizationId, status: { $in: ACTIVE_CRAWL_STATUSES } }, { sort: { createdAt: -1 } });
  if (active) return { ok: true, created: false, jobId: String(active.jobId), auditId: String(active.auditId), status: String(active.status), progress: active.progress, needsWorker: needsWorker(active) };

  const accountLimit = await consumeRateLimit(db, "seo-crawl", String(site.organizationId || site.ownerId), 5, 60 * 60_000);
  if (!accountLimit.allowed) return { ok: false, status: 429, error: "This workspace has reached its crawl limit. Try again later.", retryAfterSeconds: accountLimit.retryAfterSeconds };

  const startedAt = new Date();
  const throttle = await db.collection("websites").updateOne(
    { _id: site._id, $or: [{ lastAuditAttemptAt: { $lt: new Date(Date.now() - 60_000) } }, { lastAuditAttemptAt: { $exists: false } }] },
    { $set: { lastAuditAttemptAt: startedAt } },
  );
  if (!throttle.matchedCount) return { ok: false, status: 429, error: "Please wait one minute between site crawls." };
  const jobId = randomUUID();
  const auditId = randomUUID();
  const maxPages = Math.max(1, Math.min(seoCrawlPageLimit(), Number(site.maxPages) || 25));
  const progress = { pagesScanned: 0, pagesAttempted: 0, pagesQueued: 1, failedPages: 0, skippedByRobots: 0, maxPages };
  await jobs.insertOne({ jobId, auditId, ownerId: userId, organizationId: site.organizationId, websiteDomain: domain, websiteId: site._id, url: site.url, maxPages, status: "queued", progress, attemptCount: 0, createdAt: startedAt, updatedAt: startedAt });
  await db.collection("seo_audits").insertOne({ auditId, ownerId: userId, organizationId: site.organizationId, websiteDomain: domain, status: "queued", pageCount: 0, startedAt, source: "first_party_crawler" });
  await db.collection("seo_crawl_job_events").insertOne({ jobId, auditId, action: "queued", actorId: userId, createdAt: startedAt });
  await db.collection("audit_logs").insertOne({ ownerId: userId, organizationId: site.organizationId, websiteDomain: domain, action: "seo.audit.queued", auditId, jobId, createdAt: startedAt });
  return { ok: true, created: true, jobId, auditId, status: "queued", progress, needsWorker: true };
}
