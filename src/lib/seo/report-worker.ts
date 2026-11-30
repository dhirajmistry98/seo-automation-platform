import { randomUUID } from "node:crypto";
import { ObjectId, type Db } from "mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { escapeEmailHtml, sendTransactionalEmail } from "@/lib/email";
import { loadClientSnapshot } from "./client-report";
import { createSiteAlerts } from "./report-alerts";
import { nextReportAt } from "./report-settings";

/** Claims one site, creates an idempotent snapshot, then advances the schedule only while holding its lease. */
export async function processClientReport(db: Db, now = new Date()) {
  const lease = randomUUID();
  const site = await db.collection("websites").findOneAndUpdate({ active: { $ne: false }, $and: [
    { $or: [
      { "reportSettings.frequency": { $in: ["weekly", "monthly"] }, nextClientReportAt: { $type: "date", $lte: now } },
      { "reportSettings.alerts": true, nextClientAlertAt: { $type: "date", $lte: now } },
    ] },
    { $or: [{ clientReportLeaseUntil: { $exists: false } }, { clientReportLeaseUntil: { $lt: now } }] },
  ] }, { $set: { clientReportLease: lease, clientReportLeaseUntil: new Date(now.getTime() + 180_000) } }, { sort: { nextClientReportAt: 1 }, returnDocument: "after" });
  if (!site) return { processed: false };
  const claimed = { _id: site._id, organizationId: site.organizationId, clientReportLease: lease };
  const scope = { organizationId: site.organizationId, websiteDomain: site.domain };
  try {
    const subscriber = String(site.reportSettings?.updatedBy || "");
    const { website } = subscriber ? await findAccessibleWebsite(db, subscriber, String(site.domain), "websites.manage") : { website: null };
    if (!website || String(website.organizationId) !== String(site.organizationId)) {
      await db.collection("websites").updateOne(claimed, { $set: { "reportSettings.frequency": "off", "reportSettings.alerts": false, nextClientReportAt: null, nextClientAlertAt: null, lastClientReportStatus: "subscriber_access_removed" }, $unset: { clientReportLease: "", clientReportLeaseUntil: "" } });
      return { processed: true, status: "access_removed" };
    }
    if (!await db.collection("websites").findOne(claimed)) return { processed: false };
    const alerts = site.reportSettings?.alerts ? await createSiteAlerts(db, site, now) : 0;
    const due = site.nextClientReportAt instanceof Date && site.nextClientReportAt <= now && ["weekly", "monthly"].includes(site.reportSettings?.frequency);
    let emailStatus: string | undefined;
    if (due) {
      const scheduleKey = `${String(site._id)}:${site.nextClientReportAt.toISOString()}`;
      const filter = { ...scope, scheduleKey };
      let report = await db.collection("seo_client_reports").findOne(filter);
      if (!report) {
        const snapshot = await loadClientSnapshot(db, site);
        if (!await db.collection("websites").findOne(claimed)) return { processed: false };
        await db.collection("seo_client_reports").updateOne(filter, { $setOnInsert: { _id: new ObjectId(), ...scope, scheduleKey, ownerId: subscriber, createdBy: subscriber, source: "scheduled", createdAt: now, snapshot, emailStatus: site.reportSettings.email ? "pending" : "off" } }, { upsert: true });
        report = await db.collection("seo_client_reports").findOne(filter);
      }
      if (!report) throw new Error("Report was not saved.");
      emailStatus = String(report.emailStatus || "off");
      const href = `/dashboard/report/${encodeURIComponent(String(site.domain))}?snapshot=${String(report._id)}`;
      await db.collection("notifications").updateOne({ eventKey: `report:${String(report._id)}:${subscriber}` }, { $setOnInsert: { ...scope, eventKey: `report:${String(report._id)}:${subscriber}`, userId: subscriber, type: "seo.report", title: `SEO report ready for ${site.domain}`, message: "A dated snapshot is ready to review, print or share.", href, createdAt: now } }, { upsert: true });
      if (!await db.collection("websites").findOne(claimed)) return { processed: false };
      // Claim before sending. A timeout may follow delivery, so ambiguous attempts are never retried automatically.
      const delivery = site.reportSettings.email ? await db.collection("seo_client_reports").findOneAndUpdate({ _id: report._id, ...scope, emailStatus: "pending" }, { $set: { emailStatus: "sending", emailAttemptAt: now } }, { returnDocument: "after" }) : null;
      if (delivery) {
        const user = await db.collection<{ _id: ObjectId | string; email?: string }>("users").findOne({ _id: ObjectId.isValid(subscriber) ? new ObjectId(subscriber) : subscriber }, { projection: { email: 1 } });
        const origin = new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000");
        const url = new URL(href, origin).toString();
        const title = `SEO report for ${site.domain}`;
        const sent = user?.email && await sendTransactionalEmail({ to: user.email, subject: title, text: `Your scheduled report is ready. Sign in to review the saved snapshot: ${url}`, html: `<p>${escapeEmailHtml(title)}</p><p><a href="${escapeEmailHtml(url)}">Sign in to view your report</a></p>`, singleAttempt: true });
        emailStatus = sent ? "sent" : "unconfirmed";
        await db.collection("seo_client_reports").updateOne({ _id: report._id, ...scope, emailStatus: "sending" }, { $set: { emailStatus } });
      } else if (report.emailStatus === "sending") {
        emailStatus = "unconfirmed";
        await db.collection("seo_client_reports").updateOne({ _id: report._id, ...scope, emailStatus: "sending" }, { $set: { emailStatus } });
      }
    }
    await db.collection("websites").updateOne(claimed, { $set: { ...(due ? { nextClientReportAt: nextReportAt(site.reportSettings.frequency, now) } : {}), nextClientAlertAt: site.reportSettings?.alerts ? new Date(now.getTime() + 86400000) : null, lastClientReportAt: now, lastClientReportStatus: emailStatus === "unconfirmed" ? "email_unconfirmed" : "completed" }, $unset: { clientReportLease: "", clientReportLeaseUntil: "" } });
    return { processed: true, status: emailStatus === "unconfirmed" ? "failed" : "completed", alerts };
  } catch {
    // Keep the due timestamp for idempotency; release after a bounded retry delay.
    await db.collection("websites").updateOne(claimed, { $set: { clientReportLeaseUntil: new Date(now.getTime() + 15 * 60_000), lastClientReportStatus: "failed" }, $unset: { clientReportLease: "" } });
    return { processed: true, status: "failed" };
  }
}
