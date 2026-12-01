import clientPromise from "@/lib/mongodb";
import { isWidgetId, parseLead, visitorReport } from "@/lib/lead-widget";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { isSameOriginRequest, readJsonLimited, requestClientIp, sameOriginError } from "@/lib/security/request";
import { failure, noStore } from "@/lib/security/site-request";
import { GradeError, gradeSite } from "@/lib/seo/grade-server";
import { normalizeUrl } from "@/lib/seo/page-check";

export const maxDuration = 60;
const HOUR = 60 * 60_000;

/**
 * The audit form on a customer's website. There is no sign-in, so visitors are limited per person, per widget and overall.
 * The form runs inside our own frame, so its requests are same-origin even when it sits on someone else's page.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const { id } = await context.params;
  if (!isWidgetId(id)) return failure("This audit form is not available.", 404);
  const parsed = await readJsonLimited<Record<string, unknown>>(request, 4_096);
  if (!parsed.ok) return failure("Invalid request.", parsed.status);
  // A field real visitors never see. Bots fill it in; they get a normal-looking answer and nothing is saved.
  if (typeof parsed.value.company === "string" && parsed.value.company.trim()) return failure("The report could not be created. Please try again.", 502);
  const lead = parseLead(parsed.value);
  if (!lead.ok) return failure(lead.error, 400);
  const url = normalizeUrl(lead.value.website);
  if (!url) return failure("Enter your website address, for example example.com.", 400);

  const db = (await clientPromise).db();
  const widget = await db.collection("lead_widgets").findOne({ widgetId: id }, { projection: { userId: 1, brandName: 1 } });
  if (!widget) return failure("This audit form is not available.", 404);
  try {
    const ip = requestClientIp(request);
    // Without a trusted client-IP header every visitor looks the same, so only the shared limits apply.
    const limits: Array<[string, string, number]> = [...(ip === "unknown" ? [] : [["widget-ip", ip, 5] as [string, string, number]]), ["widget-one", id, 60], ["widget-all", "all", 300]];
    for (const [scope, identity, max] of limits) {
      const limit = await consumeRateLimit(db, scope, identity, max, HOUR);
      if (!limit.allowed) return failure(`Too many reports right now. Please try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes.`, 429, { "Retry-After": String(limit.retryAfterSeconds) });
    }
  } catch { return failure("The audit is unavailable right now.", 503); }

  try {
    const report = await gradeSite(url, 3);
    const now = new Date();
    // The lead is saved only after the report worked, so the owner does not collect people who got an error.
    await db.collection("widget_leads").insertOne({ widgetId: id, userId: widget.userId, name: lead.value.name, email: lead.value.email, website: report.domain, grade: report.grade, score: report.score, consentAt: now, createdAt: now });
    return Response.json(visitorReport(report), { headers: noStore });
  } catch (error) {
    if (error instanceof GradeError) return failure(error.message, 422);
    console.error("widget audit failed", error instanceof Error ? error.message : "unknown");
    return failure("The report could not be created. Please try again.", 502);
  }
}
