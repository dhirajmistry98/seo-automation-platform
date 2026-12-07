import { createHash } from "node:crypto";
import type { Db, Document } from "mongodb";
import { comparePositions, type ImportRow } from "./research-import";
import type { ReportSettings } from "./report-settings";
import { compare, iso, type Day } from "./search-history.ts";

export const TRAFFIC_DROP_PERCENT = 30;
export const TRAFFIC_MIN_CLICKS = 50;

/** Google clicks in the newest 7 saved days against the 7 before. Small sites are skipped so a few lost clicks do not alert. */
export function searchTrafficAlert(days: Day[]): (Alert & { observation: string }) | null {
  if (!days.length) return null;
  const to = days.reduce((latest, day) => day.date > latest ? day.date : latest, days[0].date);
  const { current, previous, hasPrevious } = compare(days, iso(Date.parse(to) - 6 * 86_400_000), to);
  if (!hasPrevious || previous.clicks < TRAFFIC_MIN_CLICKS) return null;
  const drop = Math.round((previous.clicks - current.clicks) / previous.clicks * 100);
  if (drop < TRAFFIC_DROP_PERCENT) return null;
  return { key: "traffic", observation: to, title: "Google clicks dropped", message: `Clicks from Google fell ${drop}% in the 7 days to ${to}: ${current.clicks} against ${previous.clicks} the week before (Search Console).` };
}

type Alert = { key: string; title: string; message: string };
export function auditAlerts(current: Document, previous: Document | undefined, settings: ReportSettings): Alert[] {
  const alerts: Alert[] = [];
  const critical = Number(current.issueCounts?.critical) || 0;
  const priorCritical = Number(previous?.issueCounts?.critical) || 0;
  if (critical > priorCritical) alerts.push({ key: "critical", title: "Critical audit issues increased", message: `${critical} critical issues in the latest audit, compared with ${priorCritical} in the previous audit${previous ? "" : " (no previous audit)"}.` });
  if (typeof current.score === "number" && typeof previous?.score === "number" && previous.score - current.score >= settings.healthDrop) alerts.push({ key: "health", title: "SEO health score dropped", message: `Health declined from ${previous.score} to ${current.score}. Review the latest crawl comparison.` });
  return alerts;
}

/** Stable event keys make repeated worker runs safe. Only observations made after opt-in alert the subscriber. */
export async function createSiteAlerts(db: Db, site: Document, now = new Date()) {
  const settings = site.reportSettings as ReportSettings & { updatedBy: string; updatedAt: Date };
  if (!settings?.alerts) return 0;
  const scope = { organizationId: site.organizationId, websiteDomain: site.domain };
  const since = settings.updatedAt instanceof Date ? settings.updatedAt : now;
  const audits = await db.collection("seo_audits").find({ ...scope, status: "completed" }).sort({ completedAt: -1 }).limit(2).toArray();
  const events: Array<Alert & { observation: string }> = [];
  if (audits[0]?.completedAt >= since) for (const alert of auditAlerts(audits[0], audits[1], settings)) events.push({ ...alert, observation: String(audits[0]._id) });
  const imported = await db.collection("seo_research_reports").find({ ...scope, kind: "import_positions", targetDomain: site.domain, fetchedAt: { $gte: since } }).sort({ observedDate: -1, fetchedAt: -1 }).limit(30).toArray();
  const contexts = new Set<string>();
  for (const current of imported) {
    const context = [current.provider, current.countryCode, current.device].join("|");
    if (contexts.has(context)) continue; contexts.add(context);
    const previous = await db.collection("seo_research_reports").findOne({ ...scope, kind: "import_positions", targetDomain: site.domain, provider: current.provider, countryCode: current.countryCode, device: current.device, observedDate: { $lt: current.observedDate } }, { sort: { observedDate: -1, fetchedAt: -1 } });
    if (!previous) continue;
    const drops = comparePositions(current.result as ImportRow[], previous.result as ImportRow[]).filter((r) => r.movement === "lost ranking" || typeof r.change === "number" && r.change <= -settings.rankDrop);
    if (drops.length) events.push({ key: "rank", observation: String(current._id), title: "Imported keyword rankings dropped", message: `${drops.length} checked keywords lost a ranking or fell at least ${settings.rankDrop} positions in the ${current.provider} export for ${current.countryCode}, ${current.device}, observed ${current.observedDate}.` });
  }
  const history = await db.collection("seo_search_history").find({ ...scope, date: { $gte: iso(now.getTime() - 30 * 86_400_000) } }, { projection: { _id: 0, date: 1, clicks: 1, impressions: 1, position: 1 } }).toArray() as unknown as Day[];
  const traffic = searchTrafficAlert(history);
  if (traffic && traffic.observation >= iso(since.getTime())) events.push(traffic);
  let created = 0;
  for (const event of events) {
    const eventKey = createHash("sha256").update([String(site.organizationId), site.domain, settings.updatedBy, event.observation, event.key].join(":" )).digest("hex");
    try {
      const r = await db.collection("notifications").updateOne({ eventKey }, { $setOnInsert: { ...scope, userId: settings.updatedBy, eventKey, type: "seo.alert", title: event.title, message: event.message, href: `/dashboard/report/${encodeURIComponent(String(site.domain))}`, createdAt: now } }, { upsert: true });
      created += r.upsertedCount;
    } catch (e) { if (!e || typeof e !== "object" || !("code" in e) || e.code !== 11000) throw e; }
  }
  return created;
}
