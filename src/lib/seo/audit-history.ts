import type { Db, Document } from "mongodb";

/**
 * Completed crawls for one website, newest first. A finished crawl job keeps its own summary, so crawls
 * whose audit record is missing still count towards trends. The audit record wins when both exist.
 */
export async function completedAudits(db: Db, scope: Document, limit = 10): Promise<Document[]> {
  const find = (collection: string) => db.collection(collection).find({ ...scope, status: "completed" }).sort({ completedAt: -1 }).limit(limit).toArray();
  const [audits, jobs] = await Promise.all([find("seo_audits"), find("seo_crawl_jobs")]);
  const byId = new Map<string, Document>();
  for (const job of jobs) if (job.summary?.auditId) byId.set(String(job.summary.auditId), job.summary as Document);
  for (const audit of audits) byId.set(String(audit.auditId), audit);
  const time = (audit: Document) => new Date(audit.completedAt ?? 0).getTime();
  return [...byId.values()].sort((a, b) => time(b) - time(a)).slice(0, limit);
}
